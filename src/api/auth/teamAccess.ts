export function isTeamMember(
  team: { members?: Array<{ telegramId: number; status?: string }> },
  telegramId: number,
) {
  return Boolean(
    team.members?.some(
      (member) => member.telegramId === telegramId && (!member.status || member.status === 'active'),
    ),
  )
}
