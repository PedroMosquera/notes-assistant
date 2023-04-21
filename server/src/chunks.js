import { RecursiveCharacterTextSplitter } from "langchain/text_splitter";

const splitter = new RecursiveCharacterTextSplitter({
  chunkSize: 800,
  chunkOverlap: 100,
});

// Turns [{ source, text }] notes into langchain Documents whose metadata keeps
// the note they came from.
export async function chunkNotes(notes) {
  const docs = [];
  for (const { source, text } of notes) {
    docs.push(...(await splitter.createDocuments([text], [{ source }])));
  }
  return docs;
}
