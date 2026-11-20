import {
  isEmail,
  registerDecorator,
  ValidationArguments,
  ValidationOptions,
} from 'class-validator';

/**
 * TC_AUTH_006 (M2-4-04): the sign-in identifier is an email when it contains
 * "@" and a username otherwise - usernames cannot contain "@", so the two
 * shapes never collide. The username half mirrors the users.username CHECK
 * (^[a-z][a-z0-9._]{2,29}$); inputs are lower-cased by the DTO transform
 * before this runs.
 */
export const USERNAME_PATTERN = /^[a-z][a-z0-9._]{2,29}$/;

export function isEmailOrUsername(value: unknown): boolean {
  if (typeof value !== 'string') return false;
  return value.includes('@') ? isEmail(value) : USERNAME_PATTERN.test(value);
}

export function IsEmailOrUsername(validationOptions?: ValidationOptions) {
  return function (object: object, propertyName: string): void {
    registerDecorator({
      name: 'isEmailOrUsername',
      target: object.constructor,
      propertyName,
      options: validationOptions,
      validator: {
        validate: (value: unknown): boolean => isEmailOrUsername(value),
        defaultMessage: (_args: ValidationArguments): string =>
          'Please enter a valid email or username',
      },
    });
  };
}
