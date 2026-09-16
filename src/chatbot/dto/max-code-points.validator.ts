import {
  registerDecorator,
  ValidationArguments,
  ValidationOptions,
} from 'class-validator';

/**
 * Unicode-code-point-aware max length check, for parity with the Go
 * backend's `utf8.RuneCountInString` (see migration plan decision #9).
 * class-validator's built-in `@MaxLength` uses JS's UTF-16 `.length`, which
 * over-counts astral-plane characters (rare for Thai, but the Go backend
 * counts runes, so this stays deliberately literal about matching that
 * semantics rather than "close enough").
 */
export function MaxCodePoints(
  max: number,
  validationOptions?: ValidationOptions,
) {
  return function (object: object, propertyName: string) {
    registerDecorator({
      name: 'maxCodePoints',
      target: object.constructor,
      propertyName,
      constraints: [max],
      options: validationOptions,
      validator: {
        validate(value: unknown, args: ValidationArguments) {
          if (typeof value !== 'string') return false;
          const [maxLen] = args.constraints as [number];
          return Array.from(value).length <= maxLen;
        },
        defaultMessage(args: ValidationArguments) {
          const [maxLen] = args.constraints as [number];
          return `${args.property} must not exceed ${maxLen} characters`;
        },
      },
    });
  };
}
