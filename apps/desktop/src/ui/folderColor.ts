// Stable across renames and shelf reordering, independent of any learning state.
export function folderColor(id: string) {
  const colors = ['ochre', 'mint', 'violet', 'clay']
  let index = 0
  for (const letter of id) index = (index * 31 + letter.charCodeAt(0)) % colors.length
  return colors[index]!
}
