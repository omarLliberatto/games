export class AddProducerExclusionCommand {
  constructor(
    public readonly tenantId: string,
    public readonly producerId: string,
    public readonly reason?: string,
  ) {}
}