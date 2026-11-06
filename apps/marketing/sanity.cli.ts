import { defineCliConfig } from "sanity/cli";

import { dataset, projectId } from "./sanity/project";

export default defineCliConfig({
  api: { projectId, dataset },
});
