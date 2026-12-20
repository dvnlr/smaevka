import { openDatabaseSync } from "expo-sqlite";
import { randomUUID } from "expo-crypto";
import { store } from "./store";
export const db = store(openDatabaseSync("diary.db"), randomUUID);
