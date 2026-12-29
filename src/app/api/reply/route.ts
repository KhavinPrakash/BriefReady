import { applyReply } from "@/lib/pipeline";
import { handle } from "@/lib/route";
import { replyBodySchema } from "@/lib/types";

export const maxDuration = 60;

export const POST = (req: Request) =>
  handle(req, replyBodySchema, (ask, { sources, points, reply }) => applyReply(ask, { sources, points }, reply));
