import { planner, type Resources, type Forecast } from "./launch.ts";
let prepare: ReturnType<typeof planner>;
self.onmessage = ({ data }: { data: Resources | (Forecast & { job: number }) }) => {
  if ("face" in data) {
    prepare = planner(data);
    return;
  }
  const { job } = data;
  const launch = prepare(data);
  postMessage({ job, launch }, { transfer: [launch.releases.buffer, launch.impulses.buffer] });
};
