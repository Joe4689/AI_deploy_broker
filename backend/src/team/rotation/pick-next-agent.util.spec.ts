import { pickNextAgent } from './pick-next-agent.util';

describe('pickNextAgent', () => {
  const agents = [{ id: 'a' }, { id: 'b' }, { id: 'c' }];

  it('[a,b,c] cursor a exclude b -> c', () => {
    expect(pickNextAgent(agents, 'a', 'b')).toBe('c');
  });

  it('[a,b,c] cursor c exclude a -> b (wraps)', () => {
    expect(pickNextAgent(agents, 'c', 'a')).toBe('b');
  });

  it('[a,b,c] cursor null exclude a -> b', () => {
    expect(pickNextAgent(agents, null, 'a')).toBe('b');
  });

  it('unknown cursor -> first non-excluded', () => {
    expect(pickNextAgent(agents, 'deactivated-id', 'a')).toBe('b');
    expect(pickNextAgent(agents, 'deactivated-id', 'c')).toBe('a');
  });

  it('[a] exclude a -> null', () => {
    expect(pickNextAgent([{ id: 'a' }], null, 'a')).toBeNull();
    expect(pickNextAgent([{ id: 'a' }], 'a', 'a')).toBeNull();
  });

  it('[] -> null', () => {
    expect(pickNextAgent([], null, 'a')).toBeNull();
  });
});
