const { Router } = require("express");
const multer = require("multer");
const { createAuth } = require("../middleware/auth");
const { template } = require("../imports/template");
function createRouter(deps) {
  const r = Router(),
    a = createAuth(deps),
    upload = multer({
      storage: multer.memoryStorage(),
      limits: { fileSize: 10 * 1024 * 1024, files: 1 }
    });
  r.use(["/imports", "/trainings/:id/imports"], a.requireAuth, a.requireAdmin);
  r.get("/imports/template", async (req, res) => {
    const format = req.query.format === "csv" ? "csv" : "xlsx";
    res.attachment("students." + format).send(await template(format));
  });
  r.post("/trainings/:id/imports/preview", upload.single("file"), async (req, res) =>
    res.json({
      code: 200,
      data: await deps.services.imports.preview(req.actor, {
        trainingId: req.params.id,
        file: req.file ? { filename: req.file.originalname, buffer: req.file.buffer } : null
      })
    })
  );
  r.post("/trainings/:id/imports/:previewId/commit", async (req, res) =>
    res.json({
      code: 200,
      data: await deps.services.imports.commit(req.actor, {
        trainingId: req.params.id,
        previewId: req.params.previewId
      })
    })
  );
  return r;
}
module.exports = { createRouter };
