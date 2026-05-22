import type { Server } from "node:http";

export function createFixtureServer(): Server;

export interface RunningFixtureServer {
  origin: string;
  port: number;
  close: () => Promise<void>;
}

export function startFixtureServer(): Promise<RunningFixtureServer>;
