import { z } from "zod";

export const assistantChatSchema = z.object({
  message: z
    .string({ error: "Type a question." })
    .trim()
    .min(1, "Type a question.")
    .max(2000, "Use 2000 characters or fewer."),
  history: z
    .array(
      z.object({
        role: z.enum(["user", "assistant"], { error: "Use a valid message role." }),
        content: z
          .string({ error: "A message is not valid." })
          .trim()
          .max(4000, "Use 4000 characters or fewer."),
      }),
      { error: "History must be a list of messages." },
    )
    .max(20, "Too many earlier messages.")
    .optional()
    .default([]),
});
