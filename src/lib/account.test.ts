import { describe, expect, it } from 'vitest'
import { emailProblem, passwordProblem, usernameProblem } from './account'

describe('sign-up form', () => {
  it('email', () => {
    for (const ok of ['a@b.co', ' ivan.petrov+gym@mail.example.com ']) expect(emailProblem(ok)).toBeNull()
    for (const bad of ['', 'ivan', 'ivan@mail', '@mail.ru', 'a b@mail.ru', 'a@@mail.ru', `${'x'.repeat(250)}@m.ru`]) expect(emailProblem(bad)).not.toBeNull()
  })
  it('password: 8 characters or more, no more than the server can keep', () => {
    expect(passwordProblem('12345678')).toBeNull()
    expect(passwordProblem('1234567')).toMatch(/короткий/)
    expect(passwordProblem('я'.repeat(36))).toBeNull()
    expect(passwordProblem('я'.repeat(37))).toMatch(/длинный/)
  })
  it('nick', () => {
    for (const ok of ['dih9', 'ivan_lift', 'a.b', 'X'.repeat(20)]) expect(usernameProblem(ok)).toBeNull()
    for (const bad of ['', 'ab', 'иван', 'two words', 'a-b', 'X'.repeat(21)]) expect(usernameProblem(bad)).not.toBeNull()
  })
})
