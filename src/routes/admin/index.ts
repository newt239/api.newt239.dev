import { OpenAPIHono } from "@hono/zod-openapi";

import { requireAdmin } from "~/libs/auth";
import articlesRoute from "~/routes/admin/articles";
import deployRoute from "~/routes/admin/deploy";
import imagesRoute from "~/routes/admin/images";
import slidesRoute from "~/routes/admin/slides";
import timelineRoute from "~/routes/admin/timeline";
import worksRoute from "~/routes/admin/works";

import type { AdminEnv } from "~/types/bindings";

const app = new OpenAPIHono<AdminEnv>();

app.use("*", requireAdmin);
app.route("/works", worksRoute);
app.route("/timeline", timelineRoute);
app.route("/articles", articlesRoute);
app.route("/slides", slidesRoute);
app.route("/images", imagesRoute);
app.route("/deploy", deployRoute);

export default app;
