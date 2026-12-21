export function passwordResetError(password: string, confirmation: string): string | null {
  if (password.length < 6) return "비밀번호는 6자 이상 입력해 주세요.";
  if (password !== confirmation) return "두 비밀번호가 일치하지 않아요.";
  return null;
}