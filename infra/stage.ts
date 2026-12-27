/**
 * Give every function its stage as SST_STAGE. SST itself sets it only under
 * `sst dev`. Crons, queues and routes make their functions through
 * `sst.aws.Function`, so this one place reaches them all, but only those made
 * after it runs: `sst.config.ts` calls it before anything else.
 * `scripts/__tests__/stage-environment.test.ts` checks every function.
 */
export function giveEveryFunctionItsStage() {
  $transform(sst.aws.Function, (args) => {
    args.environment = $output(args.environment).apply((environment) => ({
      ...environment,
      SST_STAGE: $app.stage,
    }));
  });
}
