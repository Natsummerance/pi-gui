/** Aggregate service and host readings. Null means the provider did not expose a value. */
export interface LiveMetrics {
  readonly totalMemoryBytes: number;
  readonly freeMemoryBytes: number;
  readonly cpuPercent: number | null;
  readonly gpuPercent: number | null;
  readonly network: {
    readonly interfaceName: string;
    readonly receivedBytesPerSecond: number;
    readonly sentBytesPerSecond: number;
  } | null;
  readonly omlx: {
    readonly modelMemoryBytes: number | null;
    readonly modelMemoryLimitBytes: number | null;
    readonly activeRequests: number | null;
    readonly waitingRequests: number | null;
  } | null;
}
