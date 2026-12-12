import { z } from "zod";
import { reportSchema } from "../packages/core";
import { writeFileSync } from "node:fs";
writeFileSync(
  "docs/report.schema.json",
  JSON.stringify(z.toJSONSchema(reportSchema), null, 2) + "\n",
);
