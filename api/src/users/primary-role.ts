import { Role } from './role.enum';

// عمود role الواحد: مدير النظام ليه الأولوية، والباقي بيتفحص من قايمة roles
export const primaryRole = (groups: { role: Role }[]) =>
  groups.some((g) => g.role === Role.Admin) ? Role.Admin : groups[0].role;
