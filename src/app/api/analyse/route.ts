import { analyse } from "@/lib/pipeline";
import { handle } from "@/lib/route";
import { analyseBodySchema } from "@/lib/types";

export const maxDuration = 60;

export const POST = (req: Request) => handle(req, analyseBodySchema, (ask, { text }) => analyse(ask, text));
