import express, { type NextFunction, type Request, type Response } from "express";
import { ZodError } from "zod";
import { authRoutes, type Authenticate, type Identity } from "./auth.ts";
import type { Pool } from "./db.ts";
import { AppError, badRequest, forbidden } from "./errors.ts";
import { permissionsFor, type Permission } from "./permissions.ts";
import type { PhotoStore } from "./photos.ts";
import * as register from "./register.ts";
import * as service from "./service.ts";
import * as team from "./team.ts";
import * as v from "./validation.ts";

export function createApp(db: Pool, authenticate: Authenticate, photos?: PhotoStore) {
  const app = express();
  app.disable("x-powered-by");
  // Items may carry a photo of up to 2 MB, which base64 makes a third larger.
  app.use("/api/inventory/items", express.json({ limit: "3mb" }));
  app.use(express.json({ limit: "100kb" }));

  app.get("/api/inventory/health", async (_req, res) => {
    await db.query("SELECT 1 FROM inventory_items LIMIT 1");
    res.json({ status: "ok" });
  });

  app.use("/api/auth", authRoutes(db));

  const api = express.Router();
  api.use(async (req, res, next) => {
    const token = /^Bearer (\S+)$/.exec(req.get("authorization") ?? "")?.[1];
    if (!token) throw new AppError(401, "unauthenticated", "Please sign in");
    const orgId = v.uuid.safeParse(req.get("x-org-id"));
    if (!orgId.success) throw badRequest("Select an organisation first");
    const identity = await authenticate(token, orgId.data);
    if (!identity) throw forbidden("You are not an active member of this organisation");
    res.locals.identity = identity;
    res.set("Cache-Control", "no-store");
    next();
  });

  /** Registers a route that needs a permission; the handler's result is sent as JSON. */
  const route = (
    method: "get" | "post" | "patch",
    path: string,
    permission: Permission,
    handler: (who: Identity, req: Request) => unknown,
    status = 200,
  ) => api[method](path, async (req: Request, res: Response) => {
    const who = res.locals.identity as Identity;
    if (!permissionsFor(who.role).includes(permission)) throw forbidden();
    res.status(status).json(await handler(who, req));
  });
  const id = (req: Request) => v.uuid.parse(req.params.id);
  const body = (req: Request) => req.body ?? {};

  api.get("/me", (_req, res) => {
    const { userId, userName, role } = res.locals.identity as Identity;
    res.json({ user_id: userId, user_name: userName, role, permissions: permissionsFor(role) });
  });

  route("get", "/team", "team.manage", (who) => team.list(db, who));
  route("post", "/team", "team.manage", (who, req) => team.add(db, who, team.addInput.parse(body(req))), 201);
  route("patch", "/team/:id", "team.manage", (who, req) => team.setRole(db, who, id(req), team.roleInput.parse(body(req)).role));
  route("post", "/team/:id/remove", "team.manage", (who, req) => team.remove(db, who, id(req)));
  route("post", "/team/:id/link", "team.manage", (who, req) => team.newLink(db, who, id(req)));
  route("patch", "/organisation", "team.manage", (who, req) =>
    team.renameOrganisation(db, who, team.organisationInput.parse(body(req)).name));

  route("get", "/dashboard", "items.view", (who) => service.dashboard(db, who));

  route("get", "/items", "items.view", (who, req) => service.listItems(db, who, v.itemQuery.parse(req.query)));
  route("get", "/items/filters", "items.view", (who) => service.itemFilters(db, who));
  // A query parameter, because a barcode may contain "/". An unknown barcode is a normal answer.
  route("get", "/items/by-barcode", "items.view", (who, req) =>
    service.findByBarcode(db, who, v.barcode.parse(req.query.barcode)));
  route("get", "/items/:id", "items.view", (who, req) => service.itemDetails(db, who, id(req)));
  api.get("/items/:id/image", async (req, res) => {
    const who = res.locals.identity as Identity;
    if (!permissionsFor(who.role).includes("items.view")) throw forbidden();
    const image = await service.itemImage(db, who, id(req), photos);
    res.set("X-Content-Type-Options", "nosniff").type(image.contentType).send(image.data);
  });
  route("post", "/items", "items.manage", (who, req) => service.createItem(db, who, v.createItem.parse(body(req)), photos), 201);
  route("post", "/items/import", "items.manage", (who, req) => service.importProducts(db, who, v.importProducts.parse(body(req))));
  route("post", "/items/barcodes", "items.manage", (who, req) =>
    service.generateBarcodes(db, who, v.generateBarcodes.parse(body(req)).item_ids));
  route("patch", "/items/:id", "items.manage", (who, req) => service.updateItem(db, who, id(req), v.updateItem.parse(body(req)), photos));
  route("post", "/items/:id/archive", "items.manage", (who, req) => service.setItemStatus(db, who, id(req), "ARCHIVED"));
  route("post", "/items/:id/restore", "items.manage", (who, req) => service.setItemStatus(db, who, id(req), "ACTIVE"));

  route("post", "/items/:id/issue", "stock.issue", (who, req) =>
    service.issueItem(db, who, id(req), v.issueItem.parse(body(req))), 201);
  route("post", "/items/:id/give-permanently", "stock.issue", (who, req) =>
    service.givePermanently(db, who, id(req), v.givePermanently.parse(body(req))), 201);
  route("post", "/items/:id/location", "stock.move", (who, req) =>
    service.changeLocation(db, who, id(req), v.changeLocation.parse(body(req))), 201);

  route("get", "/movements", "movements.view", (who, req) => service.listMovements(db, who, v.movementQuery.parse(req.query)));
  // The permission depends on the movement type; recordMovement checks it.
  route("post", "/movements", "items.view", (who, req) => service.recordMovement(db, who, v.createMovement.parse(body(req))), 201);

  route("get", "/requests", "items.view", (who, req) => service.listRequests(db, who, v.requestQuery.parse(req.query)));
  route("post", "/requests", "requests.create", (who, req) => service.createRequest(db, who, v.createRequest.parse(body(req))), 201);
  route("post", "/requests/:id/approve", "requests.approve", (who, req) =>
    service.decideRequest(db, who, id(req), "APPROVED", v.approveRequest.parse(body(req))));
  route("post", "/requests/:id/reject", "requests.approve", (who, req) =>
    service.decideRequest(db, who, id(req), "REJECTED", v.rejectRequest.parse(body(req))));
  route("post", "/requests/:id/cancel", "requests.create", (who, req) => service.cancelRequest(db, who, id(req)));
  route("post", "/requests/:id/issue", "stock.issue", (who, req) =>
    service.issueRequest(db, who, id(req), v.requestMovement.parse(body(req))));
  route("post", "/requests/:id/return", "stock.return", (who, req) =>
    service.returnRequest(db, who, id(req), v.requestMovement.parse(body(req))));
  route("post", "/requests/:id/close", "stock.issue", (who, req) => service.closeRequest(db, who, id(req)));

  for (const [kind, input] of [["categories", register.categoryInput], ["places", register.placeInput]] as const) {
    route("get", `/${kind}`, "items.view", (who) => register.list(db, who, kind));
    route("post", `/${kind}`, "items.manage", (who, req) => register.save(db, who, kind, input.parse(body(req))));
    route("post", `/${kind}/delete`, "items.manage", (who, req) => register.remove(db, who, kind, register.nameInput.parse(body(req)).name));
  }
  route("post", "/items/:id/delete", "items.manage", (who, req) => register.deleteItem(db, who, id(req)));
  route("get", "/location-changes", "movements.view", (who) => register.locationChanges(db, who));
  route("post", "/items/location", "stock.move", (who, req) => register.moveItems(db, who, register.moveInput.parse(body(req))), 201);
  route("get", "/counts", "stock.adjust", (who) => register.counts(db, who));
  route("post", "/counts", "stock.adjust", (who, req) => register.saveCount(db, who, register.countInput.parse(body(req))), 201);
  // Each mode has its own permission, checked before anything is written.
  route("post", "/bulk", "items.view", (who, req) => {
    const input = register.bulkInput.parse(body(req));
    if (!permissionsFor(who.role).includes(input.mode === "in" ? "stock.receive" : "stock.issue")) throw forbidden();
    return register.saveBulk(db, who, input);
  }, 201);

  api.get("/reports/:name", async (req, res) => {
    const who = res.locals.identity as Identity;
    if (!permissionsFor(who.role).includes("reports.view")) throw forbidden();
    const name = String(req.params.name);
    const csv = await service.report(db, who, name, v.reportQuery.parse(req.query));
    res.type("text/csv").attachment(`inventory-${name}.csv`).send(csv);
  });

  app.use("/api/inventory", api);
  app.use((_req, _res, next) => next(new AppError(404, "not_found", "Not found")));

  app.use((error: unknown, _req: Request, res: Response, _next: NextFunction) => {
    const send = (status: number, code: string, message: string) =>
      res.status(status).json({ error: { code, message } });
    if (error instanceof AppError) return send(error.status, error.code, error.message);
    if (error instanceof ZodError) {
      const issue = error.issues[0];
      const field = issue.path.join(".");
      return send(400, "invalid_request", field ? `${field}: ${issue.message}` : issue.message);
    }
    const { status, type, code, message, constraint } =
      error as { status?: number; type?: string; code?: string; message?: string; constraint?: string };
    if (type && status && status < 500) return send(status, "invalid_request", "The request could not be read");
    if (constraint === "inventory_items_org_barcode_key") {
      return send(409, "barcode_in_use", "Another item in this organisation already uses this barcode");
    }
    if (code === "23514") return send(409, "rule_violation", "This change would break a stock rule");
    console.error("Request failed:", message);
    return send(500, "server_error", "Something went wrong. Please try again.");
  });

  return app;
}
