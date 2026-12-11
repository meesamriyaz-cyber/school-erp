import { beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";

const mocks = vi.hoisted(() => ({ apiRequest: vi.fn() }));
vi.mock("../lib/api.js", () => ({ apiRequest: mocks.apiRequest }));
vi.mock("../context/authContext.js", () => ({ useAuth: () => ({ accessToken: "messaging-token", user: { role: "school_admin" } }) }));

import MessagingWorkspace from "../components/MessagingWorkspace.jsx";
import MessagingRecipientTree from "../components/MessagingRecipientTree.jsx";

const conversation = {
  _id: "conversation-1", type: "parent_teacher", status: "open",
  contextType: "student", contextId: "student-1", createdBy: "parent-1",
  lastMessageId: "message-1", lastMessagePreview: "Could we discuss homework?",
  membership: { userId: "parent-1", roleAtJoin: "parent", lastReadMessageId: null },
};

describe("School Admin unified communications navigation", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.apiRequest.mockImplementation((path) => {
      if (path === "/messaging/unified/conversations" || path === "/messaging/unified/invitations" || path === "/messaging/unified/contacts" || path === "/messaging/oversight") {
        return Promise.resolve({ success: true, data: [] });
      }
      return Promise.resolve({ success: true, data: null });
    });
  });

  it("switches between private conversations, groups and metadata oversight in one workspace", async () => {
    render(<MessagingWorkspace mode="admin" section="all" />);
    expect(await screen.findByRole("heading", { name: "School Communications" })).toBeInTheDocument();
    expect(screen.getByRole("navigation", { name: "Communications sections" })).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "Private message inbox" })).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Groups" }));
    expect(screen.getByRole("heading", { name: "Group inbox" })).toBeInTheDocument();
    expect(screen.queryByRole("heading", { name: "Start a private message" })).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Oversight" }));
    expect(screen.getByRole("heading", { name: "Communication oversight" })).toBeInTheDocument();
    expect(screen.queryByRole("heading", { name: "Group inbox" })).not.toBeInTheDocument();
  });
});

describe("MessagingWorkspace class group availability", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.apiRequest.mockImplementation((path) => {
      if (path === "/messaging/unified/conversations" || path === "/messaging/unified/invitations") return Promise.resolve({ success: true, data: [] });
      if (path === "/messaging/unified/contacts") return Promise.resolve({ success: true, data: [], classGroupMessagingEnabled: true, assignedStudentGroups: [] });
      return Promise.resolve({ success: true, data: [] });
    });
  });

  it("shows a clear empty-assignment state instead of hiding class group controls", async () => {
    render(<MessagingWorkspace mode="teacher" section="groups" />);
    expect(await screen.findByRole("heading", { name: "Class groups & announcements" })).toBeInTheDocument();
    expect(await screen.findByText("No assigned class audiences found")).toBeInTheDocument();
  });

  it("shows why class groups are unavailable when school policy is disabled", async () => {
    mocks.apiRequest.mockImplementation((path) => {
      if (path === "/messaging/unified/conversations" || path === "/messaging/unified/invitations") return Promise.resolve({ success: true, data: [] });
      if (path === "/messaging/unified/contacts") return Promise.resolve({ success: true, data: [], classGroupMessagingEnabled: false, assignedStudentGroups: [] });
      return Promise.resolve({ success: true, data: [] });
    });
    render(<MessagingWorkspace mode="teacher" section="groups" />);
    expect(await screen.findByText("Class groups are not enabled")).toBeInTheDocument();
  });
});

describe("teacher messaging workspace separation", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.apiRequest.mockImplementation((path) => {
      if (path === "/messaging/unified/conversations" || path === "/messaging/unified/invitations") return Promise.resolve({ success: true, data: [] });
      if (path === "/messaging/unified/contacts") return Promise.resolve({ success: true, data: [], classGroupMessagingEnabled: true, assignedStudentGroups: [{
        classId: "class-2", className: "Class 2", academicYearId: "year-1", sectionId: "section-b", sectionName: "B", students: [{ _id: "student-2" }],
      }] });
      return Promise.resolve({ success: true, data: [] });
    });
  });

  it("keeps the teacher private messages view free of group creation and class audience forms", async () => {
    render(<MessagingWorkspace mode="teacher" section="private" />);
    expect(await screen.findByText("Start a private message")).toBeInTheDocument();
    expect(screen.queryByText("Create a group")).not.toBeInTheDocument();
    expect(screen.queryByText("Message a class or section")).not.toBeInTheDocument();
  });

  it("shows staff group creation and class group tools together without private messaging controls", async () => {
    mocks.apiRequest.mockImplementation((path) => {
      if (path === "/messaging/unified/conversations" || path === "/messaging/unified/invitations") return Promise.resolve({ success: true, data: [] });
      if (path === "/messaging/unified/contacts") return Promise.resolve({
        success: true,
        data: [{ userId: "staff-1", role: "teacher", firstName: "Ayesha", lastName: "Khan" }],
        classGroupMessagingEnabled: true,
        assignedStudentGroups: [{
          classId: "class-2", className: "Class 2", academicYearId: "year-1", sectionId: "section-b", sectionName: "B", students: [{ _id: "student-2" }],
        }],
      });
      return Promise.resolve({ success: true, data: [] });
    });
    render(<MessagingWorkspace mode="teacher" section="groups" />);
    expect(await screen.findByRole("heading", { name: "Staff groups" })).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "Class & section groups" })).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "Create a staff group" })).toBeInTheDocument();
    expect(screen.getByText("Send a class message")).toBeInTheDocument();
    expect(screen.queryByText("Start a private message")).not.toBeInTheDocument();
  });

  it("updates the default group title when the selected audience changes", async () => {
    render(<MessagingWorkspace mode="teacher" section="groups" />);
    const audience = await screen.findByLabelText("Audience");
    fireEvent.change(audience, { target: { value: "section:section-b" } });
    expect(screen.getByLabelText("Message title")).toHaveValue("Class 2 · Section B");
  });
});

describe("MessagingWorkspace unified API integration", () => {
  it("creates a section audience and sends its opening message", async () => {
    mocks.apiRequest.mockImplementation((path, options = {}) => {
      if (path === "/messaging/unified/conversations") return Promise.resolve({ success: true, data: [] });
      if (path === "/messaging/unified/invitations") return Promise.resolve({ success: true, data: [] });
      if (path === "/messaging/unified/contacts") return Promise.resolve({
        success: true, data: [], classGroupMessagingEnabled: true, assignedStudentGroups: [{
          classId: "class-2", className: "Class 2", academicYearId: "year-1",
          sectionId: "section-a", sectionName: "A", students: [{ _id: "student-1" }],
        }],
      });
      if (path === "/messaging/unified/policy/attachments/me") return Promise.resolve({ success: true, data: { canUploadAttachments: false } });
      if (path === "/messaging/unified/groups" && options.method === "POST") return Promise.resolve({
        success: true, data: { conversation: { _id: "class-conversation-1" }, audienceCount: 24 },
      });
      if (path === "/messaging/unified/conversations/class-conversation-1/messages" && options.method === "POST") return Promise.resolve({ success: true, data: { _id: "message-1" } });
      return Promise.resolve({ success: true, data: [] });
    });

    render(<MessagingWorkspace mode="teacher" section="groups" />);
    fireEvent.change(await screen.findByLabelText("Message title"), { target: { value: "Homework update" } });
    fireEvent.change(screen.getByLabelText("Message"), { target: { value: "Complete exercises 1–5." } });
    fireEvent.change(screen.getByLabelText("Audience"), { target: { value: "section:section-a" } });
    fireEvent.change(screen.getByLabelText("Message type"), { target: { value: "announcement" } });
    fireEvent.click(screen.getByRole("button", { name: "Create class message" }));

    await waitFor(() => expect(mocks.apiRequest).toHaveBeenCalledWith(
      "/messaging/unified/groups",
      expect.objectContaining({
        method: "POST",
        body: expect.objectContaining({
          type: "class_group", contextType: "section", contextId: "section-a",
          deliveryMode: "announcement", memberIds: [],
        }),
      }),
    ));
    await waitFor(() => expect(mocks.apiRequest).toHaveBeenCalledWith(
      "/messaging/unified/conversations/class-conversation-1/messages",
      expect.objectContaining({ method: "POST", body: { body: "Complete exercises 1–5." } }),
    ));
    expect(await screen.findByText("Message sent to 24 active student accounts.")).toBeInTheDocument();
  });


  beforeEach(() => {
    vi.clearAllMocks();
    mocks.apiRequest.mockImplementation((path) => {
      if (path === "/messaging/unified/conversations") return Promise.resolve({ success: true, data: [] });
      if (path === "/messaging/unified/invitations") return Promise.resolve({ success: true, data: [] });
      if (path === "/messaging/unified/contacts") return Promise.resolve({ success: true, data: [{
        userId: "teacher-1", role: "teacher", firstName: "Ayaan", lastName: "Ahmed",
        studentIds: ["student-1"], students: [{ _id: "student-1", firstName: "Amina", lastName: "Khan" }],
      }] });
      return Promise.resolve({ success: true, data: [] });
    });
  });

  it("lets school administrators configure role and conversation-type upload permissions", async () => {
    mocks.apiRequest.mockImplementation((path, options = {}) => {
      if (path === "/messaging/oversight") return Promise.resolve({ success: true, data: [] });
      if (path === "/messaging/unified/conversations") return Promise.resolve({ success: true, data: [] });
      if (path === "/messaging/unified/contacts") return Promise.resolve({ success: true, data: [] });
      if (path === "/messaging/unified/invitations") return Promise.resolve({ success: true, data: [] });
      if (path === "/messaging/unified/policy" && options.method !== "PATCH") return Promise.resolve({ success: true, data: { messagingEnabled: true, attachmentsEnabled: false, attachmentRolePermissions: { school_admin: false, principal: false, teacher: false, accountant: false, librarian: false, transport_manager: false, parent: false, student: false }, attachmentConversationTypePermissions: { parent_teacher: true, student_teacher: true, direct: true, staff_direct: true, group: true, class_group: true, staff_group: true, parent_group: true } } });
      if (path === "/messaging/unified/policy/attachments" && options.method === "PATCH") return Promise.resolve({ success: true, data: { messagingEnabled: true, attachmentsEnabled: true, attachmentRolePermissions: options.body.rolePermissions, attachmentConversationTypePermissions: options.body.conversationTypePermissions } });
      return Promise.resolve({ success: true, data: [] });
    });
    render(<MessagingWorkspace mode="admin" section="groups" />);
    const teacherUpload = await screen.findByRole("checkbox", { name: "Teacher" });
    fireEvent.click(teacherUpload);
    expect(screen.getByRole("checkbox", { name: "Teacher" })).toBeChecked();
    expect(screen.getByRole("checkbox", { name: "Student" })).not.toBeChecked();
    const parentTeacherType = screen.getByRole("checkbox", { name: "Parent / teacher conversations" });
    fireEvent.click(parentTeacherType);
    expect(parentTeacherType).not.toBeChecked();
    fireEvent.click(screen.getByRole("button", { name: "Save attachment permissions" }));
    await waitFor(() => expect(mocks.apiRequest).toHaveBeenCalledWith(
      "/messaging/unified/policy/attachments",
      expect.objectContaining({
        method: "PATCH",
        body: { rolePermissions: expect.objectContaining({ teacher: true, student: false }), conversationTypePermissions: expect.objectContaining({ parent_teacher: false, staff_direct: true }) },
        accessToken: "messaging-token",
      }),
    ));
    expect(screen.getByText(/ClamAV scanning is mandatory/)).toBeInTheDocument();
  });

  it("creates a unified parent-teacher conversation and sends the opening message", async () => {
    mocks.apiRequest.mockImplementation((path, options = {}) => {
      if (path === "/messaging/unified/contacts") return Promise.resolve({ success: true, data: [{
        userId: "teacher-1", role: "teacher", firstName: "Ayaan", lastName: "Ahmed",
        studentIds: ["student-1"], students: [{ _id: "student-1", firstName: "Amina", lastName: "Khan" }],
      }] });
      if (path === "/messaging/unified/conversations" && options.method === "POST") {
        return Promise.resolve({ success: true, data: { conversation: { ...conversation, _id: "conversation-new" }, created: true } });
      }
      if (path === "/messaging/unified/conversations" && options.method !== "POST") {
        return Promise.resolve({ success: true, data: [{ ...conversation, _id: "conversation-new" }] });
      }
      if (path === "/messaging/unified/conversations/conversation-new/messages" && options.method === "POST") {
        return Promise.resolve({ success: true, data: { _id: "message-new", senderUserId: "parent-1", senderRole: "parent", body: "Please discuss homework.", createdAt: "2026-11-10T08:00:00.000Z" } });
      }
      if (path === "/messaging/unified/conversations/conversation-new/messages") {
        return Promise.resolve({ success: true, data: [{ _id: "message-new", senderUserId: "parent-1", senderRole: "parent", body: "Please discuss homework.", createdAt: "2026-11-10T08:00:00.000Z" }] });
      }
      return Promise.resolve({ success: true, data: {} });
    });
    render(<MessagingWorkspace mode="parent" />);
    expect(await screen.findByText("Start a private message")).toBeInTheDocument();
    expect(screen.getByText("Amina Khan")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: /Amina Khan/ }));
    fireEvent.click(within(screen.getByRole("complementary", { name: "Recipient folders" })).getByRole("button", { name: /Ayaan Ahmed/ }));
    expect(screen.getByRole("heading", { name: "Ayaan Ahmed" })).toBeInTheDocument();
    fireEvent.change(screen.getByPlaceholderText("Write your message…"), { target: { value: "Please discuss homework." } });
    fireEvent.click(screen.getByRole("button", { name: "Send message" }));
    await waitFor(() => expect(mocks.apiRequest).toHaveBeenCalledWith("/messaging/unified/conversations", expect.objectContaining({
      method: "POST", accessToken: "messaging-token",
      body: { recipientUserId: "teacher-1", recipientRole: "teacher", studentId: "student-1" },
    })));
    await waitFor(() => expect(mocks.apiRequest).toHaveBeenCalledWith("/messaging/unified/conversations/conversation-new/messages", expect.objectContaining({
      method: "POST", accessToken: "messaging-token", body: { body: "Please discuss homework." },
    })));
    expect(await screen.findByText("Please discuss homework.")).toBeInTheDocument();
  });


  it("starts a one-to-one staff conversation and sends the first message without student context", async () => {
    const directConversation = { _id: "staff-direct-1", type: "staff_direct", status: "open", memberCount: 2 };
    mocks.apiRequest.mockImplementation((path, options = {}) => {
      if (path === "/messaging/unified/contacts") return Promise.resolve({ success: true, data: [
        { userId: "teacher-2", role: "teacher", firstName: "Sara", lastName: "Ali", studentIds: [] },
      ] });
      if (path === "/messaging/unified/invitations") return Promise.resolve({ success: true, data: [] });
      if (path === "/messaging/unified/conversations" && options.method === "POST") {
        return Promise.resolve({ success: true, data: { conversation: directConversation, created: true } });
      }
      if (path === "/messaging/unified/conversations" && options.method !== "POST") {
        return Promise.resolve({ success: true, data: [directConversation] });
      }
      if (path === "/messaging/unified/conversations/staff-direct-1/messages" && options.method === "POST") {
        return Promise.resolve({ success: true, data: { _id: "staff-message-1", senderUserId: "teacher-1", senderRole: "teacher", body: "Can we discuss the timetable?" } });
      }
      if (path === "/messaging/unified/conversations/staff-direct-1/messages") {
        return Promise.resolve({ success: true, data: [{ _id: "staff-message-1", senderUserId: "teacher-1", senderRole: "teacher", body: "Can we discuss the timetable?", createdAt: "2026-12-05T08:00:00.000Z" }] });
      }
      return Promise.resolve({ success: true, data: {} });
    });

    render(<MessagingWorkspace mode="teacher" />);
    const recipientTree = await screen.findByRole("complementary", { name: "Recipient folders" });
    fireEvent.click(within(recipientTree).getByRole("button", { name: /Teacher/ }));
    fireEvent.click(within(recipientTree).getByRole("button", { name: /Sara Ali/ }));
    expect(screen.getByRole("heading", { name: "Sara Ali" })).toBeInTheDocument();
    fireEvent.change(screen.getByPlaceholderText("Write your message…"), {
      target: { value: "Can we discuss the timetable?" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Send message" }));

    await waitFor(() => expect(mocks.apiRequest).toHaveBeenCalledWith(
      "/messaging/unified/conversations",
      expect.objectContaining({
        method: "POST", accessToken: "messaging-token",
        body: { recipientUserId: "teacher-2", recipientRole: "teacher" },
      }),
    ));
    await waitFor(() => expect(mocks.apiRequest).toHaveBeenCalledWith(
      "/messaging/unified/conversations/staff-direct-1/messages",
      expect.objectContaining({
        method: "POST", accessToken: "messaging-token",
        body: { body: "Can we discuss the timetable?" },
      }),
    ));
    expect(await screen.findByText("Can we discuss the timetable?")).toBeInTheDocument();
    expect(mocks.apiRequest).not.toHaveBeenCalledWith(
      "/messaging/unified/groups",
      expect.anything(),
    );
  });

  it("shows the actual counterpart rather than an unrelated contact for a staff direct conversation", async () => {
    const directConversation = {
      _id: "staff-direct-header", type: "staff_direct", status: "open",
      createdBy: "admin-1", title: "",
      counterpart: { _id: "teacher-saima", firstName: "Saima", lastName: "Khan", role: "teacher" },
      membership: { userId: "admin-1", roleAtJoin: "school_admin", lastReadMessageId: null },
      lastMessageId: "staff-message-1", lastMessagePreview: "Please review this",
    };
    mocks.apiRequest.mockImplementation((path) => {
      if (path === "/messaging/unified/contacts") return Promise.resolve({ success: true, data: [
        { userId: "teacher-aijaz", role: "teacher", firstName: "Aijaz", lastName: "Ahmed" },
      ] });
      if (path === "/messaging/unified/conversations") return Promise.resolve({ success: true, data: [directConversation] });
      if (path === "/messaging/unified/invitations") return Promise.resolve({ success: true, data: [] });
      if (path === "/messaging/unified/conversations/staff-direct-header/messages") return Promise.resolve({ success: true, data: [
        { _id: "staff-message-1", senderUserId: "teacher-saima", senderRole: "teacher", body: "Please review this" },
      ] });
      return Promise.resolve({ success: true, data: [] });
    });

    render(<MessagingWorkspace mode="admin" section="private" />);
    const inboxItem = await screen.findByRole("button", { name: /Saima Khan/ });
    expect(inboxItem).toBeInTheDocument();
    fireEvent.click(inboxItem);
    expect(await screen.findByRole("heading", { name: "Saima Khan" })).toBeInTheDocument();
    expect(screen.queryByRole("heading", { name: "Aijaz Ahmed" })).not.toBeInTheDocument();
  });

  it("loads unified inbox messages and marks the conversation read", async () => {
    mocks.apiRequest.mockImplementation((path) => {
      if (path === "/messaging/unified/contacts") return Promise.resolve({ success: true, data: [{
        userId: "parent-1", role: "parent", firstName: "Parent", lastName: "Khan", studentIds: ["student-1"],
      }] });
      if (path === "/messaging/unified/conversations") return Promise.resolve({ success: true, data: [{ ...conversation, membership: { ...conversation.membership, userId: "teacher-1", roleAtJoin: "teacher" } }] });
      if (path === "/messaging/unified/conversations/conversation-1/messages") return Promise.resolve({ success: true, data: [{
        _id: "message-1", senderUserId: "parent-1", senderRole: "parent", body: "Could we discuss homework?", createdAt: "2026-11-10T07:00:00.000Z",
      }] });
      return Promise.resolve({ success: true, data: {} });
    });
    render(<MessagingWorkspace mode="teacher" />);
    fireEvent.click(await screen.findByRole("button", { name: /Could we discuss homework/ }));
    expect(await screen.findByText("Could we discuss homework?")).toBeInTheDocument();
    await waitFor(() => expect(mocks.apiRequest).toHaveBeenCalledWith("/messaging/unified/conversations/conversation-1/read", expect.objectContaining({ method: "PATCH" })));
  });

  it("shows and accepts pending group invitations", async () => {
    mocks.apiRequest.mockImplementation((path, options = {}) => {
      if (path === "/messaging/unified/conversations") return Promise.resolve({ success: true, data: [] });
      if (path === "/messaging/unified/contacts") return Promise.resolve({ success: true, data: [] });
      if (path === "/messaging/unified/invitations") return Promise.resolve({ success: true, data: [{ conversationId: { _id: "group-1", title: "Academic Coordination", type: "staff_group", status: "open" }, createdAt: "2026-12-01T10:00:00.000Z" }] });
      if (path === "/messaging/unified/groups/group-1/invitation" && options.method === "PATCH") return Promise.resolve({ success: true, data: { status: "active" } });
      return Promise.resolve({ success: true, data: {} });
    });
    render(<MessagingWorkspace mode="teacher" section="groups" />);
    expect(await screen.findByText("Academic Coordination")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Accept" }));
    await waitFor(() => expect(mocks.apiRequest).toHaveBeenCalledWith("/messaging/unified/groups/group-1/invitation", expect.objectContaining({ method: "PATCH", accessToken: "messaging-token", body: { accept: true } })));
  });

  it("creates a staff group and sends invitations to selected colleagues", async () => {
    mocks.apiRequest.mockImplementation((path, options = {}) => {
      if (path === "/messaging/unified/conversations") return Promise.resolve({ success: true, data: [] });
      if (path === "/messaging/unified/contacts") return Promise.resolve({ success: true, data: [
        { userId: "teacher-2", role: "teacher", firstName: "Sara", lastName: "Ali" },
        { userId: "admin-2", role: "school_admin", firstName: "Malik", lastName: "Uzair" },
      ] });
      if (path === "/messaging/unified/invitations") return Promise.resolve({ success: true, data: [] });
      if (path === "/messaging/unified/groups" && options.method === "POST") return Promise.resolve({ success: true, data: { invitedCount: 1 } });
      return Promise.resolve({ success: true, data: [] });
    });
    render(<MessagingWorkspace mode="admin" section="groups" />);
    fireEvent.change(await screen.findByPlaceholderText("e.g. Academic coordination"), { target: { value: "Academic Team" } });
    const inviteDetails = screen.getByText(/Invite colleagues/).closest("details");
    expect(inviteDetails).not.toHaveAttribute("open");
    fireEvent.click(screen.getByText(/Invite colleagues/));
    expect(inviteDetails).toHaveAttribute("open");
    expect(screen.getByText("0 selected of 2")).toBeInTheDocument();
    fireEvent.change(screen.getByPlaceholderText("Search by name or role…"), { target: { value: "Sara" } });
    expect(screen.getByText("Sara Ali")).toBeInTheDocument();
    expect(screen.queryByText("Malik Uzair")).not.toBeInTheDocument();
    fireEvent.click(screen.getByLabelText(/Sara Ali/));
    expect(screen.getByText("1 selected of 2")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Create staff group and invite" }));
    await waitFor(() => expect(mocks.apiRequest).toHaveBeenCalledWith("/messaging/unified/groups", expect.objectContaining({
      method: "POST", accessToken: "messaging-token",
      body: { type: "staff_group", title: "Academic Team", description: "", memberIds: ["teacher-2"] },
    })));
  });

  it("shows pending group invitations in the administrator workspace without replacing oversight", async () => {
    mocks.apiRequest.mockImplementation((path) => {
      if (path === "/messaging/oversight") return Promise.resolve({ success: true, data: [{ _id: "oversight-1", status: "open", studentId: { firstName: "Amina", lastName: "Khan" } }] });
      if (path === "/messaging/unified/conversations") return Promise.resolve({ success: true, data: [] });
      if (path === "/messaging/unified/invitations") return Promise.resolve({ success: true, data: [{ conversationId: { _id: "group-admin-1", title: "Leadership Team", type: "staff_group", status: "open" }, createdAt: "2026-12-05T08:00:00.000Z" }] });
      return Promise.resolve({ success: true, data: [] });
    });
    render(<MessagingWorkspace mode="admin" section="groups" />);
    expect(await screen.findByText("Leadership Team")).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "Group invitations" })).toBeInTheDocument();
    expect(screen.queryByText("Amina Khan")).not.toBeInTheDocument();
    expect(screen.queryByText(/Communication oversight/)).not.toBeInTheDocument();
    expect(mocks.apiRequest).toHaveBeenCalledWith("/messaging/unified/invitations", expect.objectContaining({ accessToken: "messaging-token" }));
  });

  it("shows authorized direct and group conversations in the administrator inbox", async () => {
    mocks.apiRequest.mockImplementation((path) => {
      if (path === "/messaging/oversight") return Promise.resolve({ success: true, data: [] });
      if (path === "/messaging/unified/conversations") return Promise.resolve({ success: true, data: [
        { _id: "group-admin-2", title: "Academic Coordination", type: "staff_group", status: "open", memberCount: 3 },
        { _id: "direct-admin-1", title: "Parent conversation", type: "parent_teacher", status: "open" },
      ] });
      if (path === "/messaging/unified/invitations") return Promise.resolve({ success: true, data: [] });
      return Promise.resolve({ success: true, data: [] });
    });
    render(<MessagingWorkspace mode="admin" section="private" />);
    expect(await screen.findByText("Parent conversation")).toBeInTheDocument();
    expect(screen.queryByText("Academic Coordination")).not.toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "Private message inbox" })).toBeInTheDocument();
  });

  it("clicks an assigned student leaf and messages the active student account directly", async () => {
    mocks.apiRequest.mockImplementation((path, options = {}) => {
      if (path === "/messaging/unified/contacts") return Promise.resolve({
        success: true,
        data: [{ userId: "student-user-9", role: "student", firstName: "Hammad", lastName: "Ali", studentIds: ["student-hammad"], students: [{ _id: "student-hammad", firstName: "Hammad", lastName: "Ali" }] }],
        assignedStudentGroups: [{ classId: "class-2", className: "Class 2", sectionId: "section-b", sectionName: "B", students: [{ _id: "student-hammad", firstName: "Hammad", lastName: "Ali", messagingRecipient: { userId: "student-user-9", role: "student", firstName: "Hammad", lastName: "Ali" } }] }],
      });
      if (path === "/messaging/unified/conversations" && options.method === "POST") return Promise.resolve({ success: true, data: { conversation: { ...conversation, _id: "student-conversation" }, created: true } });
      if (path === "/messaging/unified/conversations" && options.method !== "POST") return Promise.resolve({ success: true, data: [{ ...conversation, _id: "student-conversation" }] });
      if (path.endsWith("/messages")) return Promise.resolve({ success: true, data: [] });
      return Promise.resolve({ success: true, data: {} });
    });
    render(<MessagingWorkspace mode="teacher" />);
    const recipientTree = await screen.findByRole("complementary", { name: "Recipient folders" });
    fireEvent.click(within(recipientTree).getByRole("button", { name: /Class 2/ }));
    fireEvent.click(within(recipientTree).getByRole("button", { name: /B/ }));
    const studentLeaf = screen.getByRole("button", { name: /Hammad Ali.*Student account/ });
    expect(studentLeaf).not.toHaveAttribute("aria-expanded");
    fireEvent.click(studentLeaf);
    expect(screen.getByRole("heading", { name: "Hammad Ali" })).toBeInTheDocument();
    fireEvent.change(screen.getByPlaceholderText("Write your message…"), { target: { value: "Please bring your notebook." } });
    fireEvent.click(screen.getByRole("button", { name: "Send message" }));
    await waitFor(() => expect(mocks.apiRequest).toHaveBeenCalledWith("/messaging/unified/conversations", expect.objectContaining({
      method: "POST", body: { recipientUserId: "student-user-9", recipientRole: "student", studentId: "student-hammad" },
    })));
    expect(mocks.apiRequest).toHaveBeenCalledWith(
      "/messaging/unified/conversations/student-conversation/messages",
      expect.objectContaining({ method: "POST", body: { body: "Please bring your notebook." } }),
    );
  });

  it("automatically refreshes a staged attachment until the scan becomes clean", async () => {
    const activeConversation = {
      _id: "attachment-thread", type: "staff_direct", status: "open", memberCount: 2,
      counterpart: { _id: "teacher-2", firstName: "Sara", lastName: "Ali", role: "teacher" },
      membership: { userId: "teacher-1", roleAtJoin: "teacher", lastReadMessageId: null },
    };
    mocks.apiRequest.mockImplementation((path, options = {}) => {
      if (path === "/messaging/unified/contacts") return Promise.resolve({ success: true, data: [
        { userId: "teacher-2", role: "teacher", firstName: "Sara", lastName: "Ali", studentIds: [] },
      ] });
      if (path === "/messaging/unified/invitations") return Promise.resolve({ success: true, data: [] });
      if (path === "/messaging/unified/policy/attachments/me") return Promise.resolve({ success: true, data: {
        canUploadAttachments: true, attachmentConversationTypePermissions: { staff_direct: true },
      } });
      if (path === "/messaging/unified/conversations" && options.method === "POST") {
        return Promise.resolve({ success: true, data: { conversation: activeConversation, created: true } });
      }
      if (path === "/messaging/unified/conversations") return Promise.resolve({ success: true, data: [activeConversation] });
      if (path === "/messaging/unified/conversations/attachment-thread/messages" && options.method === "POST") {
        return Promise.resolve({ success: true, data: { _id: "first-message", body: "Hello Sara" } });
      }
      if (path === "/messaging/unified/conversations/attachment-thread/messages") return Promise.resolve({ success: true, data: [] });
      if (path === "/messaging/unified/conversations/attachment-thread/exports") return Promise.resolve({ success: true, data: [] });
      if (path === "/messaging/unified/conversations/attachment-thread/read") return Promise.resolve({ success: true, data: {} });
      if (path === "/messaging/unified/conversations/attachment-thread/attachments" && options.method === "POST") {
        return Promise.resolve({ success: true, data: { id: "attachment-1", originalName: "proof.jpg", scanStatus: "pending" } });
      }
      if (path === "/messaging/unified/conversations/attachment-thread/attachments/attachment-1/status") {
        return Promise.resolve({ success: true, data: { id: "attachment-1", originalName: "proof.jpg", scanStatus: "clean" } });
      }
      return Promise.resolve({ success: true, data: [] });
    });

    render(<MessagingWorkspace mode="teacher" />);
    const recipientTree = await screen.findByRole("complementary", { name: "Recipient folders" });
    fireEvent.click(within(recipientTree).getByRole("button", { name: /Teacher/ }));
    fireEvent.click(within(recipientTree).getByRole("button", { name: /Sara Ali/ }));
    fireEvent.change(screen.getByPlaceholderText("Write your message…"), { target: { value: "Hello Sara" } });
    fireEvent.click(screen.getByRole("button", { name: "Send message" }));
    expect(await screen.findByRole("heading", { name: "Sara Ali" })).toBeInTheDocument();

    const file = new File(["image-bytes"], "proof.jpg", { type: "image/jpeg" });
    fireEvent.change(screen.getByLabelText(/Attach PDF or image/), { target: { files: [file] } });
    expect(await screen.findByText("proof.jpg · Pending scan · checking automatically")).toBeInTheDocument();
    expect(await screen.findByText("proof.jpg · Clean", {}, { timeout: 6000 })).toBeInTheDocument();
    expect(mocks.apiRequest).toHaveBeenCalledWith(
      "/messaging/unified/conversations/attachment-thread/attachments/attachment-1/status",
      expect.objectContaining({ accessToken: "messaging-token" }),
    );
  }, 10000);

  it("shows the student inbox first and opens existing teacher messages", async () => {
    mocks.apiRequest.mockImplementation((path) => {
      if (path === "/messaging/unified/conversations") return Promise.resolve({
        success: true, data: [{
          _id: "student-thread-1", type: "student_teacher", status: "open",
          contextType: "student", contextId: "student-1", createdBy: "teacher-1",
          lastMessageId: "message-2", lastMessagePreview: "Please bring your notebook.",
          lastMessageAt: "2026-12-05T08:00:00.000Z",
          counterpart: { _id: "teacher-1", firstName: "Saim", lastName: "Yousuf", role: "teacher" },
          membership: { userId: "student-user-1", roleAtJoin: "student", lastReadMessageId: null },
        }],
      });
      if (path === "/messaging/unified/contacts") return Promise.resolve({
        success: true, data: [{ userId: "teacher-1", role: "teacher", firstName: "Saim", lastName: "Yousuf", studentIds: ["student-1"] }],
      });
      if (path === "/messaging/unified/invitations") return Promise.resolve({ success: true, data: [] });
      if (path === "/messaging/unified/conversations/student-thread-1/messages") return Promise.resolve({
        success: true, data: [{ _id: "message-2", senderUserId: "teacher-1", senderRole: "teacher", body: "Please bring your notebook.", createdAt: "2026-12-05T08:00:00.000Z" }],
      });
      return Promise.resolve({ success: true, data: [] });
    });
    render(<MessagingWorkspace mode="student" />);
    expect(await screen.findByRole("heading", { name: "Your conversations" })).toBeInTheDocument();
    expect(screen.getByText(/Please bring your notebook\./)).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: /Saim Yousuf/ }));
    expect(await screen.findByText("Please bring your notebook.")).toBeInTheDocument();
    expect(screen.queryByText("Recipients")).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "New message" }));
    expect(screen.getByText("Recipients")).toBeInTheDocument();
  });

  it("lists only active student accounts as direct selectable leaves", async () => {
    const selected = [];
    render(<MessagingRecipientTree
      contacts={[{ userId: "student-user-1", role: "student", firstName: "Hammad", lastName: "Ali" }]}
      assignedStudentGroups={[{
        classId: "class-2", className: "Class 2", sectionId: "section-b", sectionName: "B",
        students: [{
          _id: "student-1", firstName: "Hammad", lastName: "Ali",
          messagingRecipient: { userId: "student-user-1", role: "student", firstName: "Hammad", lastName: "Ali" },
        }],
      }]}
      mode="teacher" selectedRecipientId=""
      onSelect={(contact, studentId) => selected.push([contact.userId, studentId])}
    />);
    fireEvent.click(screen.getByRole("button", { name: /Class 2/ }));
    fireEvent.click(screen.getByRole("button", { name: /B/ }));
    const leaf = screen.getByRole("button", { name: /Hammad Ali.*Student account/ });
    fireEvent.click(leaf);
    expect(selected).toEqual([["student-user-1", "student-1"]]);
    expect(screen.queryByText("Student record")).not.toBeInTheDocument();
  });

  it("groups student-linked recipients into expandable folders and filters the recipient tree", async () => {
    mocks.apiRequest.mockImplementation((path) => {
      if (path === "/messaging/unified/conversations") return Promise.resolve({ success: true, data: [] });
      if (path === "/messaging/unified/invitations") return Promise.resolve({ success: true, data: [] });
      if (path === "/messaging/unified/contacts") return Promise.resolve({ success: true, data: [
        { userId: "teacher-1", role: "teacher", firstName: "Ayaan", lastName: "Ahmed", studentIds: ["student-1"], students: [{ _id: "student-1", firstName: "Amina", lastName: "Khan" }] },
        { userId: "teacher-2", role: "teacher", firstName: "Sara", lastName: "Ali", studentIds: ["student-2"], students: [{ _id: "student-2", firstName: "Zara", lastName: "Khan" }] },
      ] });
      return Promise.resolve({ success: true, data: [] });
    });
    render(<MessagingWorkspace mode="parent" />);
    expect(await screen.findByRole("button", { name: /Amina Khan/ })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /Zara Khan/ })).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: /Amina Khan/ }));
    expect(within(screen.getByRole("complementary", { name: "Recipient folders" })).getByRole("button", { name: /Ayaan Ahmed/ })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Sara Ali/ })).toBeNull();
    fireEvent.change(screen.getByPlaceholderText("Search people or students…"), { target: { value: "Sara" } });
    expect(screen.getByRole("button", { name: /Sara Ali/ })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Ayaan Ahmed/ })).toBeNull();
  });

  it("keeps administrator oversight metadata-only", async () => {
    mocks.apiRequest.mockResolvedValue({ success: true, data: [{
      _id: "conversation-1", status: "open", lastMessageAt: "2026-11-10T08:00:00.000Z",
      studentId: { firstName: "Amina", lastName: "Khan", admissionNumber: "PEI-002" },
      guardianId: { firstName: "Parent", lastName: "Khan" },
      parentUserId: null,
      teacherUserId: { firstName: "Ayaan", lastName: "Ahmed" },
      parentUnreadCount: 1, teacherUnreadCount: 0,
    }] });
    render(<MessagingWorkspace mode="admin" section="oversight" />);
    expect(await screen.findByText("Parent–teacher metadata only. Private message contents are not available through oversight.")).toBeInTheDocument();
    expect(screen.getByText("Amina Khan")).toBeInTheDocument();
    expect(screen.getByText("Parent Khan")).toBeInTheDocument();
    expect(screen.getByText("Ayaan Ahmed")).toBeInTheDocument();
    expect(screen.queryByText("Could we discuss homework?")).toBeNull();
  });
  it("keeps student members read-only in teacher-only class announcements", async () => {
    const announcement = {
      _id: "class-announcement-1", title: "Class 2 homework", type: "class_group",
      status: "open", contextType: "section", settings: { onlyAdminsCanPost: true, allowReplies: false },
      membership: { userId: "student-user-1", roleAtJoin: "student", memberType: "member", lastReadMessageId: null },
      lastMessageId: "class-message-1", lastMessagePreview: "Complete exercises 1–5.",
    };
    mocks.apiRequest.mockImplementation((path) => {
      if (path === "/messaging/unified/conversations") return Promise.resolve({ success: true, data: [announcement] });
      if (path === "/messaging/unified/contacts") return Promise.resolve({ success: true, data: [] });
      if (path === "/messaging/unified/invitations") return Promise.resolve({ success: true, data: [] });
      if (path === "/messaging/unified/policy/attachments/me") return Promise.resolve({ success: true, data: { canUploadAttachments: false } });
      if (path === "/messaging/unified/conversations/class-announcement-1/messages") return Promise.resolve({ success: true, data: [
        { _id: "class-message-1", senderUserId: "teacher-user-1", senderRole: "teacher", body: "Complete exercises 1–5." },
      ] });
      if (path === "/messaging/unified/groups/class-announcement-1/members") return Promise.resolve({ success: true, data: [] });
      return Promise.resolve({ success: true, data: [] });
    });

    render(<MessagingWorkspace mode="student" />);
    fireEvent.click(await screen.findByRole("button", { name: /Class 2 homework/ }));
    expect(await screen.findByText("Complete exercises 1–5.")).toBeInTheDocument();
    expect(screen.getByText(/teacher-only announcement/i)).toBeInTheDocument();
    expect(screen.queryByPlaceholderText("Write a message…")).not.toBeInTheDocument();
  });

});
