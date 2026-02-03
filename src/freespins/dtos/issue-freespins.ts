import { ApiProperty } from "@nestjs/swagger";
import { addDays } from "date-fns";

export class IssueFreespinsDto {
  @ApiProperty({
    example: ['c110c60e-3786-489b-b52f-8333aaf7771a']
  }) 
  games: string[];
  
  @ApiProperty({
    example: 10,
  }) 
  freespinsQuantity: number;
  
  @ApiProperty({
    example: addDays(new Date(), 1)
  }) 
  validUntil: Date;
  
  @ApiProperty({
    example: '41fa89c8-ef88-4c2e-b4c3-d2b531539ef5'
  }) 
  playerId: string;
}
