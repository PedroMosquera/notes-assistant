import { fileURLToPath } from "node:url";
import dotenv from "dotenv";

dotenv.config({ path: fileURLToPath(new URL("../../.env", import.meta.url)) });

const { createApp } = await import("./app.js");
const { askModel, chatModel } = await import("./llm.js");

const port = process.env.PORT || 3001;
createApp({ ask: askModel, chat: chatModel }).listen(port, () => {
  console.log(`server listening on ${port}`);
});
