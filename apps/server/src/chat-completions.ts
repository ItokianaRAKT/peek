import { z } from "zod";
import { countTokens, tokenCount } from "./providers.ts";

const usageSchema = z.object({
  prompt_tokens: tokenCount,
  completion_tokens: tokenCount,
  total_tokens: tokenCount,
});

type ToolCall = { id?: string; index?: number; name: string; arguments: string };

/** The text of a message, with a placeholder for its images, files and sounds. */
function readContent(content: any): string {
  if (typeof content === "string") return content;
  if (!Array.isArray(content)) return "";
  return content.map((part) => (part?.type === "text" ? part.text : `[${part?.type ?? "unknown"}]`)).join("\n");
}

/** What a trace keeps from the messages of a request. Unchecked: they come from any client. */
export function readMessages(messages: any[]) {
  const textOf = (...roles: string[]) =>
    messages.filter((message) => roles.includes(message?.role)).map(({ content }) => readContent(content));
  return {
    systemPrompt: textOf("system", "developer").join("\n\n") || null,
    userPrompt: textOf("user").at(-1) ?? "",
    /** Without the tool definitions and the size of images. */
    estimatedTokens: countTokens(messages.map((message) => readContent(message?.content)).join("")),
  };
}

function parseJson(text: string): any {
  try {
    return JSON.parse(text);
  } catch {
    return null;
  }
}

/** The JSON value of each server-sent event. Skips `[DONE]`, comments, and malformed or cut events. */
const parseEvents = (text: string) =>
  text
    .replace(/\r\n?/g, "\n")
    .split("\n\n")
    .map((event) =>
      parseJson(
        event
          .split("\n")
          .filter((line) => line.startsWith("data:"))
          .map((line) => line.slice(5))
          .join("\n"),
      ),
    );

/** Reads the first answer of a complete or partial body, JSON or SSE. */
export function readCompletion(body: string, isStream: boolean) {
  const chunks = isStream ? parseEvents(body) : [parseJson(body)];
  let text = "";
  const toolCalls: ToolCall[] = [];
  let usage: z.output<typeof usageSchema> | undefined;
  let failed = false;

  for (const chunk of chunks) {
    // Groq reports both under x_groq in a stream.
    if (chunk?.error || chunk?.x_groq?.error) failed = true;
    usage = usageSchema.safeParse(chunk?.usage ?? chunk?.x_groq?.usage).data ?? usage;
    if (!Array.isArray(chunk?.choices)) continue;
    const choice = chunk.choices.find((choice: any) => !choice?.index);
    const message = choice?.delta ?? choice?.message;
    text += readContent(message?.content ?? message?.refusal);
    if (!Array.isArray(message?.tool_calls)) continue;
    for (const { id, index, function: fn } of message.tool_calls) {
      let call = toolCalls.findLast((call) => call.index === index);
      // Some providers give the same index, or none, to every call: a new id is a new call.
      if (!call || (id && id !== call.id)) toolCalls.push((call = { id, index, name: "", arguments: "" }));
      call.name ||= fn?.name ?? "";
      call.arguments += fn?.arguments ?? "";
    }
  }

  const calls = toolCalls.map(({ name, arguments: args }) => ({ name, arguments: args }));
  return { response: text || (calls.length ? JSON.stringify(calls) : null), usage, failed };
}
