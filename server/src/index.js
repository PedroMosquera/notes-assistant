import { fileURLToPath } from "node:url";
import dotenv from "dotenv";

dotenv.config({ path: fileURLToPath(new URL("../../.env", import.meta.url)) });

const { createApp } = await import("./app.js");
const { chatModel, streamModel } = await import("./llm.js");

const port = process.env.PORT || 3001;
createApp({ chat: chatModel, stream: streamModel }).listen(port, () => {
  console.log(`server listening on ${port}`);
});
