import { ApiProperty } from "@nestjs/swagger";

export class FreespinFinishRequest {
  @ApiProperty() issue_id: string;
  @ApiProperty() amount: string;
  @ApiProperty() payload?: string;
  @ApiProperty({ required: false }) currency?: string;
}

export class FreespinFinishResponse {
  @ApiProperty() balance: string;
}
