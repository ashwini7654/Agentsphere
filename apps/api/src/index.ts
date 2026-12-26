import cors from "cors";
import express from "express";
import { APP_NAME, DEFAULT_API_PORT } from "@agentsphere/shared";

const app = express();
const port = Number(process.env.API_PORT) || DEFAULT_API_PORT;

app.use(cors());
app.use(express.json());

app.get("/health", (_req, res) => {
  res.json({
    service: `${APP_NAME}-api`,
    status: "ok",
  });
});

app.listen(port, () => {
  console.log(`${APP_NAME} API listening on port ${port}`);
});
