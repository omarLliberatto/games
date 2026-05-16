export class RemoveProducerExclusionCommand {
  constructor(
    public readonly exclusionId: string,
    public readonly tenantId?: string,
  ) {}
}
