export class RemoveGameExclusionCommand {
  constructor(
    public readonly exclusionId: string,
    public readonly tenantId?: string,
  ) {}
}
