import "dotenv/config";
import express from "express";
import bodyParser from "body-parser";
import { formSubmit } from "./formSubmit.js";
import helmet from "helmet";

const app = express();
const port = process.env.PORT || 3000;
console.log(`Starting server on port ${port} ${process.env.PORT}`);

app.use(express.static("public"));
app.use(helmet());
app.use(bodyParser.json());
app.post("/submit", formSubmit);
app.use((err, req, res, _next) => {
  console.error(err);
  console.error(err.stack);
  res.status(500).json({ error: err.message || err });
});
app.listen(port, () => console.log(`Listening on port ${port}!`));
