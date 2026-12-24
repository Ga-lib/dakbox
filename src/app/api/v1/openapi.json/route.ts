import { appUrl } from "@/lib/env";

const ref = (name: string) => ({ $ref: `#/components/schemas/${name}` });
const json = (schema: object) => ({ content: { "application/json": { schema } } });
const ok = (description: string, schema: object) => ({ description, ...json(schema) });
const id = { name: "id", in: "path", required: true, schema: { type: "string" } };
const problems = {
  401: ok("The key is missing or wrong", ref("Error")), 429: ok("Too many requests", ref("Error")),
};
const date = { type: "string", format: "date-time" };
const amount = { type: "object", properties: { used: { type: "integer" }, limit: { type: "integer" } } };
const status = { type: "string", enum: ["new", "read", "spam"] };

export function GET() {
  return Response.json({
    openapi: "3.1.0",
    info: { title: "Dakbox API", version: "1", description: "Read form messages, manage forms and check usage." },
    servers: [{ url: `${appUrl}/api/v1` }],
    security: [{ key: [] }],
    paths: {
      "/forms": {
        get: { summary: "List forms", responses: { 200: ok("All forms", { type: "object", properties: { data: { type: "array", items: ref("Form") } } }), ...problems } },
        post: {
          summary: "Create a form",
          requestBody: { required: true, ...json({ type: "object", required: ["name"], properties: { name: { type: "string", maxLength: 80 } } }) },
          responses: { 201: ok("The new form", ref("Form")), 402: ok("The plan has no forms left", ref("Error")), ...problems },
        },
      },
      "/forms/{id}/messages": {
        get: {
          summary: "List messages, newest first",
          parameters: [
            id,
            { name: "status", in: "query", description: "Without it, spam is left out.", schema: status },
            { name: "limit", in: "query", schema: { type: "integer", minimum: 1, maximum: 100, default: 25 } },
            { name: "cursor", in: "query", description: "next_cursor from the page before", schema: { type: "string" } },
            { name: "search", in: "query", schema: { type: "string" } },
          ],
          responses: {
            200: ok("One page of messages", { type: "object", properties: { data: { type: "array", items: ref("Message") }, next_cursor: { type: ["string", "null"] } } }),
            404: ok("No such form", ref("Error")), ...problems,
          },
        },
      },
      "/messages/{id}": {
        patch: {
          summary: "Change a message's status", parameters: [id],
          requestBody: { required: true, ...json({ type: "object", required: ["status"], properties: { status } }) },
          responses: { 200: ok("The changed message", ref("Message")), 404: ok("No such message", ref("Error")), ...problems },
        },
        delete: { summary: "Delete a message", parameters: [id], responses: { 204: { description: "Deleted" }, 404: ok("No such message", ref("Error")), ...problems } },
      },
      "/usage": { get: { summary: "This month's usage", responses: { 200: ok("Usage and limits", ref("Usage")), ...problems } } },
    },
    components: {
      securitySchemes: { key: { type: "http", scheme: "bearer", description: "A key from the API keys page" } },
      schemas: {
        Form: { type: "object", properties: { id: { type: "string" }, name: { type: "string" }, active: { type: "boolean" }, endpoint: { type: "string" }, created_at: date } },
        Message: { type: "object", properties: { id: { type: "string" }, status, fields: { type: "object", additionalProperties: { type: "string" } }, origin: { type: ["string", "null"] }, created_at: date } },
        Usage: { type: "object", properties: { plan: { type: "string", enum: ["free", "pro", "business"] }, period: { type: "string" }, resets_at: date, messages: amount, forms: amount } },
        Error: { type: "object", properties: { error: { type: "object", properties: { code: { type: "string" }, message: { type: "string" } } } } },
      },
    },
  });
}
