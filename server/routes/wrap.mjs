// Async-route wrapper for Express 4. Express 4 doesn't catch rejections from
// async route handlers — a thrown error would leave the client hanging forever
// (and possibly crash the process). createRouter() returns a Router whose
// handlers are wrapped so rejections flow to next(err) and hit the central API
// error middleware registered in server/index.mjs. Error middleware (4 args)
// is left untouched.
import { Router } from "express";

const asyncHandler = (fn) => (req, res, next) => Promise.resolve(fn(req, res, next)).catch(next);

export function createRouter() {
  const router = Router();
  for (const method of ["get", "post", "put", "delete"]) {
    const register = router[method].bind(router);
    router[method] = (path, ...handlers) =>
      register(path, ...handlers.map((fn) => (fn.length >= 4 ? fn : asyncHandler(fn))));
  }
  return router;
}
