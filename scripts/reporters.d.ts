// The Mochawesome tools ship without types; this covers what scripts/report.ts uses.
declare module 'mochawesome-report-generator' {
  const marge: {
    create(data: unknown, options: Record<string, unknown>): Promise<string[]>;
  };
  export default marge;
}
