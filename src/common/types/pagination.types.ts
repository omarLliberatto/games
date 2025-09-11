import { Type } from '@nestjs/common';
import { ApiProperty } from '@nestjs/swagger';

/**
 * @description Define la estructura de las opciones para la función de paginación.
 * @param A - El tipo de los argumentos para `findMany` del modelo de Prisma.
 */
export type PaginateOptions<A> = {
  args?: A;
  pagination?: {
    limit?: number;
    cursor?: string;
    cursorKey?: string;
  };
};

/**
 * Este es un tipo genérico para usar con TypeScript en tu código.
 * Asegura la consistencia en los retornos de tus servicios y controladores.
 */
export interface PaginateResult<T> {
  data: T[];
  nextCursor: string | null;
}

/**
 * Esta es la función "Factory" que genera una clase DTO para Swagger.
 * @param T_DTO - El DTO concreto que representará cada item en el array 'data'.
 */
export function createPaginatedResponseDto<T>(
  T_DTO: Type<T>,
): Type<PaginateResult<T>> {
  // Usamos 'class expression' para crear una clase dinámicamente
  class PaginatedResponseHost implements PaginateResult<T> {
    @ApiProperty({
      isArray: true,
      type: T_DTO, // 👈 Aquí usamos el DTO concreto que pasamos como argumento
    })
    data: T[];

    @ApiProperty({
      type: String,
      nullable: true,
      description: 'El cursor para obtener la siguiente página de resultados.',
      example: 'cjz1x2y3z4a5b6c7d8e9f0',
    })
    nextCursor: string | null;
  }

  // Devolvemos la clase recién creada
  return PaginatedResponseHost;
}
