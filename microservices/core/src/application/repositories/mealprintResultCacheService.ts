import Elysia from "elysia";
import { MealprintResultCacheRepository } from "./mealprintResultCacheRepository";

export const MealprintResultCacheService = new Elysia({
  name: "MealprintResultCacheService",
}).decorate(
  "MealprintResultCacheRepository",
  new MealprintResultCacheRepository(),
);
