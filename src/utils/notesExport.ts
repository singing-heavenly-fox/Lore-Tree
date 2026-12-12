// Build a clean Markdown export of a tree's notes and resources
import type { SkillTree } from "../types/tree";

export function buildTreeNotesMarkdown(
  tree: SkillTree,
  resourceUrls: Record<string, string>
): string {
  const exportedOn = new Date().toISOString().slice(0, 10);
  const lines: string[] = [
    `# ${tree.title}`,
    "",
    `_Exported from LoreTree on ${exportedOn}_`,
    "",
  ];

  for (const node of tree.nodes) {
    lines.push(`## ${node.title}`, "");
    lines.push(`**Status:** ${node.status} · **XP:** ${node.xp}`);

    if (node.prerequisites.length > 0) {
      lines.push(`**Prerequisites:** ${node.prerequisites.join(", ")}`);
    }
    lines.push("");

    if (node.description.trim()) {
      lines.push(node.description.trim(), "");
    }

    const resourceUrl = resourceUrls[`${tree.id}:${node.id}`];
    if (resourceUrl) {
      lines.push(`**Resource:** [${resourceUrl}](${resourceUrl})`, "");
    }

    if (node.links.length > 0) {
      lines.push("**Links:**");
      for (const link of node.links) {
        lines.push(`- [${link}](${link})`);
      }
      lines.push("");
    }

    if (node.subQuests && node.subQuests.length > 0) {
      lines.push("**Sub-quests:**");
      for (const quest of node.subQuests) {
        lines.push(`- [${quest.done ? "x" : " "}] ${quest.text}`);
      }
      lines.push("");
    }

    if (node.notes.trim()) {
      lines.push("**My notes:**", "", node.notes.trim(), "");
    } else {
      lines.push("**My notes:** _None yet._", "");
    }

    lines.push("---", "");
  }

  return lines.join("\n").trimEnd() + "\n";
}
