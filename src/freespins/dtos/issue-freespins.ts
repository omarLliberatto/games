import { ApiProperty } from "@nestjs/swagger";
import { addDays } from "date-fns";

export class IssueFreespinsDto {
  @ApiProperty({
    example: ['0d90f6d4-bd99-438f-8040-019fa24ee5c8']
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
    example: 'f47ac10b-58cc-4372-a567-0e02b2c3d479'
  }) 
  playerId: string;
}
