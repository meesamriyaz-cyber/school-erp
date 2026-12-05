import { useMemo, useState } from "react";

const idOf = (value) => String(value?._id || value || "");
const displayName = (person) => [person?.firstName, person?.lastName].filter(Boolean).join(" ") || person?.name || "School user";
const roleLabel = (role) => String(role || "member").replaceAll("_", " ").replace(/\\b\\w/g, (letter) => letter.toUpperCase());
const staffRoles = ["school_admin", "principal", "teacher", "accountant", "librarian", "transport_manager"];

function FolderButton({ label, count, open, onClick, depth = 0 }) {
  return <button type="button" className="messaging-tree-folder" style={{ "--tree-depth": depth }} aria-expanded={open} onClick={onClick}>
    <span className="messaging-tree-folder-main"><span className="messaging-tree-chevron">{open ? "▾" : "▸"}</span><span className="messaging-tree-folder-icon">{open ? "📂" : "📁"}</span><span>{label}</span></span>
    <span className="messaging-tree-count">{count}</span>
  </button>;
}

function PersonButton({ contact, selected, onClick, depth = 0, detail = "" }) {
  return <button type="button" className={"messaging-tree-person" + (selected ? " selected" : "")} style={{ "--tree-depth": depth }} aria-pressed={selected} onClick={onClick}>
    <span className="messaging-tree-avatar">{displayName(contact).split(/\\s+/).slice(0, 2).map((part) => part[0] || "").join("").toUpperCase()}</span>
    <span className="messaging-tree-person-copy"><strong>{displayName(contact)}</strong><small>{detail || roleLabel(contact.role)}</small></span>
  </button>;
}

export default function MessagingRecipientTree({ contacts, mode, selectedRecipientId, onSelect }) {
  const [query, setQuery] = useState("");
  const [expanded, setExpanded] = useState({ students: true, staff: true });
  const toggle = (key) => setExpanded((current) => ({ ...current, [key]: !current[key] }));
  const data = useMemo(() => {
    const students = new Map();
    for (const contact of contacts) {
      for (const student of contact.students || []) {
        if (student?._id) students.set(idOf(student._id), student);
      }
    }
    const normalized = query.trim().toLocaleLowerCase();
    const matches = (contact) => !normalized || [
      displayName(contact), contact.role, contact.userId, ...(contact.students || []).map(displayName),
    ].join(" ").toLocaleLowerCase().includes(normalized);
    const studentFolders = [...students.entries()].map(([studentId, student]) => ({
      id: studentId,
      student,
      contacts: contacts.filter((contact) => (contact.studentIds || []).some((id) => idOf(id) === studentId) && matches(contact)),
    })).filter((folder) => folder.contacts.length && matches(folder.student));
    const staffGroups = staffRoles.map((role) => ({
      role,
      contacts: contacts.filter((contact) => contact.role === role && !(contact.studentIds || []).length && matches(contact)),
    })).filter((group) => group.contacts.length);
    const otherContacts = contacts.filter((contact) => !staffRoles.includes(contact.role)
      && !(contact.studentIds || []).length && matches(contact));
    return { studentFolders, staffGroups, otherContacts, matches: contacts.filter(matches) };
  }, [contacts, query]);
  const searching = Boolean(query.trim());

  return <aside className="messaging-recipient-tree" aria-label="Recipient folders">
    <div className="messaging-tree-title"><div><h4>Recipients</h4><span>{contacts.length} available contacts</span></div></div>
    <label className="messaging-tree-search"><span aria-hidden="true">⌕</span><input type="search" value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Search people or students…" /></label>
    {searching ? <div className="messaging-tree-results">
      <span className="messaging-tree-section-label">SEARCH RESULTS · {data.matches.length}</span>
      {data.matches.map((contact) => <PersonButton key={idOf(contact.userId)} contact={contact} selected={selectedRecipientId === idOf(contact.userId)} onClick={() => onSelect(contact)} />)}
      {!data.matches.length && <p className="messaging-tree-empty">No matching recipients.</p>}
    </div> : <div className="messaging-tree-groups">
      {(mode === "parent" || data.studentFolders.length > 0) && <>
        <FolderButton label="Students" count={data.studentFolders.length} open={expanded.students} onClick={() => toggle("students")} />
        {expanded.students && <div className="messaging-tree-children">
          {data.studentFolders.map((folder) => {
            const key = "student:" + folder.id;
            const open = Boolean(expanded[key]);
            return <div key={folder.id}>
              <FolderButton label={displayName(folder.student)} count={folder.contacts.length} open={open} depth={1} onClick={() => toggle(key)} />
              {open && <div className="messaging-tree-children">
                {folder.contacts.map((contact) => <PersonButton key={idOf(contact.userId)} contact={contact} selected={selectedRecipientId === idOf(contact.userId)} depth={2} detail={roleLabel(contact.role)} onClick={() => onSelect(contact)} />)}
              </div>}
            </div>;
          })}
          {!data.studentFolders.length && <p className="messaging-tree-empty">No student-linked recipients available.</p>}
        </div>}
      </>}
      {(data.staffGroups.length > 0 || data.otherContacts.length > 0) && <>
        <FolderButton label="Staff" count={data.staffGroups.reduce((sum, group) => sum + group.contacts.length, 0) + data.otherContacts.length} open={expanded.staff} onClick={() => toggle("staff")} />
        {expanded.staff && <div className="messaging-tree-children">
          {data.staffGroups.map((group) => {
            const key = "role:" + group.role;
            const open = Boolean(expanded[key]);
            return <div key={group.role}>
              <FolderButton label={roleLabel(group.role)} count={group.contacts.length} open={open} depth={1} onClick={() => toggle(key)} />
              {open && <div className="messaging-tree-children">
                {group.contacts.map((contact) => <PersonButton key={idOf(contact.userId)} contact={contact} selected={selectedRecipientId === idOf(contact.userId)} depth={2} onClick={() => onSelect(contact)} />)}
              </div>}
            </div>;
          })}
          {data.otherContacts.map((contact) => <PersonButton key={idOf(contact.userId)} contact={contact} selected={selectedRecipientId === idOf(contact.userId)} depth={1} onClick={() => onSelect(contact)} />)}
        </div>}
      </>}
    </div>}
  </aside>;
}
