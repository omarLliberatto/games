import { IQueryHandler, QueryHandler } from "@nestjs/cqrs";
import { PrismaService } from "src/prisma/prisma.service";
import { GetTenantGameExclusionsQuery } from "../impl/get-tenant-game-exclusions.query";

@QueryHandler(GetTenantGameExclusionsQuery)
export class GetTenantGameExclusionsHandler
  implements IQueryHandler<GetTenantGameExclusionsQuery>
{
  constructor(private readonly prisma: PrismaService) {}

  async execute(query: GetTenantGameExclusionsQuery) {
    return this.prisma.gameExclusion.findMany({
      where: {
        tenantId: query.tenantId,
      },
      include: {
        game: {
          select: {
            id: true,
            title: true,
            producerName: true,
          },
        },
      },
      orderBy: {
        createdAt: "desc",
      },
    });
  }
}