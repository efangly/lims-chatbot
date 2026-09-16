import { plainToInstance } from 'class-transformer';
import { validate } from 'class-validator';
import { ChatRequestDto } from './chat-request.dto';

describe('ChatRequestDto', () => {
  async function validateQuestion(question: unknown) {
    const dto = plainToInstance(ChatRequestDto, { question });
    return validate(dto);
  }

  it('accepts a normal Thai-language question', async () => {
    const errors = await validateQuestion(
      'มี sample อะไรบ้างที่ยังค้างสถานะ pending เกิน 7 วัน?',
    );
    expect(errors).toHaveLength(0);
  });

  it('rejects an empty question', async () => {
    const errors = await validateQuestion('');
    expect(errors.length).toBeGreaterThan(0);
    expect(errors[0].constraints).toHaveProperty('isNotEmpty');
  });

  it('rejects a non-string question', async () => {
    const errors = await validateQuestion(12345);
    expect(errors.length).toBeGreaterThan(0);
    expect(errors[0].constraints).toHaveProperty('isString');
  });

  it('accepts exactly 500 Unicode code points', async () => {
    const question = 'ก'.repeat(500);
    const errors = await validateQuestion(question);
    expect(errors).toHaveLength(0);
  });

  it('rejects a question over 500 Unicode code points', async () => {
    const question = 'ก'.repeat(501);
    const errors = await validateQuestion(question);
    expect(errors.length).toBeGreaterThan(0);
    expect(errors[0].constraints).toHaveProperty('maxCodePoints');
  });

  it('uses Unicode code point length, not UTF-16 length, for astral-plane characters', async () => {
    // Each of these emoji is 1 Unicode code point but 2 UTF-16 code units,
    // so a naive `.length` check would (incorrectly) count 600 here.
    const question = '😀'.repeat(300);
    const errors = await validateQuestion(question);
    expect(errors).toHaveLength(0);
  });
});
