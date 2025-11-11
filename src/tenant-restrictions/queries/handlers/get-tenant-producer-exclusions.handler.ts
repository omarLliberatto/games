import { IQueryHandler, QueryHandler } from "@nestjs/cqrs";
import { PrismaService } from "src/prisma/prisma.service";
import { GetTenantProducerExclusionsQuery } from "../impl/get-tenant-producer-exclusions.query";

@QueryHandler(GetTenantProducerExclusionsQuery)
export class GetTenantProducerExclusionsHandler
  implements IQueryHandler<GetTenantProducerExclusionsQuery>
{
  constructor(private readonly prisma: PrismaService) {}

  async execute(query: GetTenantProducerExclusionsQuery) {
    return this.prisma.producerExclusion.findMany({
      where: {
        tenantId: query.tenantId,
      },
      include: {
        producer: {
          select: {
            id: true,
            name: true,
          },
        },
      },
      orderBy: {
        createdAt: "desc",
      },
    });
  }
}