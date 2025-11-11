export class AddGameExclusionCommand {
  constructor(
    public readonly tenantId: string,
    public readonly gameId: string,
    public readonly reason?: string,
  ) {}
}