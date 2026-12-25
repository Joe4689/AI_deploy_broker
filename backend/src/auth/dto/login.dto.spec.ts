import { plainToInstance } from 'class-transformer';
import { validateSync } from 'class-validator';
import { LoginDto } from './login.dto';

describe('LoginDto', () => {
  it('trims and lowercases the email so capitalized input matches stored users', () => {
    const dto = plainToInstance(LoginDto, {
      email: '  Broker1@BrokerIQ.com ',
      password: 'irrelevant-here',
    });

    expect(dto.email).toBe('broker1@brokeriq.com');
    expect(validateSync(dto)).toHaveLength(0);
  });
});
