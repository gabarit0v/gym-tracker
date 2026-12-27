// What the sign-up form accepts. The function "register" checks the same things again on the server.
export const USERNAME = /^[A-Za-z0-9_.]{3,20}$/
export const PASSWORD_MIN = 8

/** Each check returns what is wrong, or null */
export const emailProblem = (v: string) => (/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(v.trim()) && v.trim().length <= 254 ? null : 'Проверьте адрес почты: в нём опечатка')
export const passwordProblem = (v: string) =>
  v.length < PASSWORD_MIN ? `Пароль слишком короткий, минимальная длина: ${PASSWORD_MIN} знаков` : new TextEncoder().encode(v).length > 72 ? 'Пароль слишком длинный' : null
export const usernameProblem = (v: string) => (USERNAME.test(v.trim()) ? null : 'Имя пользователя: от 3 до 20 знаков, латинские буквы, цифры, точка и подчёркивание')
