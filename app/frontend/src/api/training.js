import { get, post } from "./client";
export const listTrainings = () => get("/trainings");
export const snapshot = (id, params, options) =>
  get("/trainings/" + id + "/snapshot", params, options);
export const action = (groupId, name, body) => post("/groups/" + groupId + "/" + name, body);
