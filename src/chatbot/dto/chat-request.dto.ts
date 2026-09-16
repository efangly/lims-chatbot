import { IsNotEmpty, IsString } from 'class-validator';
import { MaxCodePoints } from './max-code-points.validator';

/**
 * Mirrors the old Go backend's request shape (`docs/chatbot-frontend-integration.md`
 * section 1: `{ question: string }`, 1-500 characters) exactly -- migration
 * plan decision #9. Length is checked in Unicode code points, not UTF-16
 * code units, since questions are Thai text (see `MaxCodePoints`).
 */
export class ChatRequestDto {
  @IsString()
  @IsNotEmpty({ message: 'question must not be empty' })
  @MaxCodePoints(500, { message: 'question must not exceed 500 characters' })
  question!: string;
}
