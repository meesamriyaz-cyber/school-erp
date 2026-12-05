import { beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";

const mocks = vi.hoisted(() => ({ apiRequest: vi.fn() }));
vi.mock("../lib/api.js", () => ({ apiRequest: mocks.apiRequest }));
vi.mock("../context/authContext.js", () => ({ useAuth: () => ({ accessToken: "messaging-token" }) }));

import MessagingWorkspace from "../components/MessagingWorkspace.jsx";
import MessagingRecipientTree from "../components/MessagingRecipientTree.jsx";

const conversation = {
  _id: "conversation-1", type: "parent_teacher", status: "open",
  contextType: "student", contextId: "student-1", createdBy: "parent-1",
  lastMessageId: "message-1", lastMessagePreview: "Could we discuss homework?",
  membership: { userId: "parent-1", roleAtJoin: "parent", lastReadMessageId: null },
};

describe("MessagingWorkspace unified API integration", () => {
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
    fireEvent.click(screen.getByRole("button", { name: /Ayaan Ahmed/ }));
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
    fireEvent.click(await screen.findByRole("button", { name: /Staff/ }));
    fireEvent.click(screen.getByRole("button", { name: /Teachers/ }));
    fireEvent.click(screen.getByRole("button", { name: /Sara Ali/ }));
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

  it("shows registered guardian records even when they have no linked parent login", () => {
    render(<MessagingRecipientTree contacts={[]} assignedStudentGroups={[{
      classId: "class-2", className: "Class 2", sectionId: "section-b", sectionName: "B",
      students: [{
        _id: "hammad", firstName: "Hammad", lastName: "Ali",
        guardianCount: 2, linkedGuardianCount: 0, communicationEligibleGuardianCount: 1,
        messagingRecipients: [],
        guardianRecords: [
          { guardianId: "father", firstName: "Ali", lastName: "Riyaz", relationship: "father", relationshipStatus: "active", guardianStatus: "active", receivesCommunication: true, userId: null },
          { guardianId: "mother", firstName: "Saim", lastName: "Yousuf", relationship: "mother", relationshipStatus: "active", guardianStatus: "active", receivesCommunication: false, userId: null },
        ],
      }],
    }]} mode="teacher" selectedRecipientId="" onSelect={() => {}} />);
    fireEvent.click(screen.getByRole("button", { name: /My classes/ }));
    fireEvent.click(screen.getByRole("button", { name: /Class 2/ }));
    fireEvent.click(screen.getByRole("button", { name: /B/ }));
    expect(screen.getByText("Ali Riyaz")).toBeInTheDocument();
    expect(screen.getByText("Saim Yousuf")).toBeInTheDocument();
    expect(screen.getByText(/Father · No linked parent login/)).toBeInTheDocument();
    expect(screen.getByText(/Mother · Not enabled for messaging/)).toBeInTheDocument();
  });

  it("shows each linked parent account separately beneath the assigned student", () => {
    const selected = [];
    const contacts = [
      { userId: "father-user", role: "parent", firstName: "Ali", lastName: "Riyaz", studentIds: ["hammad"] },
      { userId: "mother-user", role: "parent", firstName: "Saim", lastName: "Yousuf", studentIds: ["hammad"] },
    ];
    const assignedStudentGroups = [{
      classId: "class-2", className: "Class 2", sectionId: "section-b", sectionName: "B",
      students: [{
        _id: "hammad", firstName: "Hammad", lastName: "Ali",
        guardianCount: 2, linkedGuardianCount: 2, verifiedGuardianCount: 1,
        messagingRecipients: [
          { userId: "father-user", role: "parent", firstName: "Ali", lastName: "Riyaz" },
          { userId: "mother-user", role: "parent", firstName: "Saim", lastName: "Yousuf" },
        ],
      }],
    }];
    render(<MessagingRecipientTree contacts={contacts} assignedStudentGroups={assignedStudentGroups}
      mode="teacher" selectedRecipientId="" onSelect={(contact, studentId) => selected.push([contact.userId, studentId])} />);
    fireEvent.click(screen.getByRole("button", { name: /My classes/ }));
    fireEvent.click(screen.getByRole("button", { name: /Class 2/ }));
    fireEvent.click(screen.getByRole("button", { name: /B/ }));
    expect(screen.getByText("Hammad Ali")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: /Ali Riyaz/ }));
    fireEvent.click(screen.getByRole("button", { name: /Saim Yousuf/ }));
    expect(selected).toEqual([["father-user", "hammad"], ["mother-user", "hammad"]]);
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
    render(<MessagingWorkspace mode="teacher" />);
    expect(await screen.findByText("Academic Coordination")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Accept" }));
    await waitFor(() => expect(mocks.apiRequest).toHaveBeenCalledWith("/messaging/unified/groups/group-1/invitation", expect.objectContaining({ method: "PATCH", accessToken: "messaging-token", body: { accept: true } })));
  });

  it("creates a staff group and sends invitations to selected colleagues", async () => {
    mocks.apiRequest.mockImplementation((path, options = {}) => {
      if (path === "/messaging/unified/conversations") return Promise.resolve({ success: true, data: [] });
      if (path === "/messaging/unified/contacts") return Promise.resolve({ success: true, data: [{
        userId: "teacher-2", role: "teacher", firstName: "Sara", lastName: "Ali",
      }] });
      if (path === "/messaging/unified/invitations") return Promise.resolve({ success: true, data: [] });
      if (path === "/messaging/unified/groups" && options.method === "POST") return Promise.resolve({ success: true, data: { invitedCount: 1 } });
      return Promise.resolve({ success: true, data: [] });
    });
    render(<MessagingWorkspace mode="teacher" />);
    fireEvent.change(await screen.findByPlaceholderText("e.g. Academic coordination"), { target: { value: "Academic Team" } });
    fireEvent.click(screen.getByLabelText(/Sara Ali/));
    fireEvent.click(screen.getByRole("button", { name: "Create group and invite" }));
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
    render(<MessagingWorkspace mode="admin" />);
    expect(await screen.findByText("Leadership Team")).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "Group invitations" })).toBeInTheDocument();
    expect(screen.getByText("Amina Khan")).toBeInTheDocument();
    expect(screen.getByText(/Communication oversight/)).toBeInTheDocument();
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
    render(<MessagingWorkspace mode="admin" />);
    expect(await screen.findByText("Academic Coordination")).toBeInTheDocument();
    expect(screen.getByText("Parent conversation")).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "Private & group inbox" })).toBeInTheDocument();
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
    fireEvent.click(await screen.findByRole("button", { name: /My classes/ }));
    fireEvent.click(screen.getByRole("button", { name: /Class 2/ }));
    fireEvent.click(screen.getByRole("button", { name: /B/ }));
    const studentLeaf = screen.getByRole("button", { name: /Hammad Ali.*Student account/ });
    expect(studentLeaf).not.toHaveAttribute("aria-expanded");
    fireEvent.click(studentLeaf);
    expect(screen.getByRole("heading", { name: "Hammad Ali" })).toBeInTheDocument();
    fireEvent.change(screen.getByPlaceholderText("Write your message…"), { target: { value: "Please bring your notebook." } });
    fireEvent.click(screen.getByRole("button", { name: "Send message" }));
    await waitFor(() => expect(mocks.apiRequest).toHaveBeenCalledWith("/messaging/unified/conversations", expect.objectContaining({
      method: "POST", body: { recipientUserId: "student-user-9", recipientRole: "student", studentId: "student-hammad" },
    })));
  });

  it("uses the linked parent or guardian account when an assigned student has no active login", async () => {
    mocks.apiRequest.mockImplementation((path) => {
      if (path === "/messaging/unified/conversations") return Promise.resolve({ success: true, data: [] });
      if (path === "/messaging/unified/invitations") return Promise.resolve({ success: true, data: [] });
      if (path === "/messaging/unified/contacts") return Promise.resolve({
        success: true,
        data: [{ userId: "parent-9", role: "parent", firstName: "Parent", lastName: "Ali", studentIds: ["student-hammad"], students: [{ _id: "student-hammad", firstName: "Hammad", lastName: "Ali" }] }],
        assignedStudentGroups: [{ classId: "class-2", className: "Class 2", sectionId: "section-b", sectionName: "B", students: [{ _id: "student-hammad", firstName: "Hammad", lastName: "Ali", messagingRecipient: { userId: "parent-9", role: "parent", firstName: "Parent", lastName: "Ali" } }] }],
      });
      return Promise.resolve({ success: true, data: [] });
    });
    render(<MessagingWorkspace mode="teacher" />);
    fireEvent.click(await screen.findByRole("button", { name: /My classes/ }));
    fireEvent.click(screen.getByRole("button", { name: /Class 2/ }));
    fireEvent.click(screen.getByRole("button", { name: /B/ }));
    fireEvent.click(screen.getByRole("button", { name: /Hammad Ali.*Parent \/ Guardian account/ }));
    expect(screen.getByRole("heading", { name: "Parent Ali" })).toBeInTheDocument();
    expect(screen.getByText(/Regarding Hammad Ali/)).toBeInTheDocument();
  });

  it("shows assigned students grouped by class and section even when they are not messaging contacts", async () => {
    mocks.apiRequest.mockImplementation((path) => {
      if (path === "/messaging/unified/conversations") return Promise.resolve({ success: true, data: [] });
      if (path === "/messaging/unified/invitations") return Promise.resolve({ success: true, data: [] });
      if (path === "/messaging/unified/contacts") return Promise.resolve({
        success: true,
        data: [{ userId: "teacher-2", role: "teacher", firstName: "Sara", lastName: "Ali" }],
        assignedStudentGroups: [{
          classId: "class-1", className: "Class 6", sectionId: "section-1", sectionName: "Section A",
          students: [{ _id: "student-no-login", firstName: "Amina", lastName: "Khan" }],
        }],
      });
      return Promise.resolve({ success: true, data: [] });
    });
    render(<MessagingWorkspace mode="teacher" />);
    expect(await screen.findByRole("button", { name: /My classes/ })).toHaveTextContent("1");
    fireEvent.click(screen.getByRole("button", { name: /Class 6/ }));
    fireEvent.click(screen.getByRole("button", { name: /Section A/ }));
    expect(screen.getByText("Amina Khan")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /Amina Khan.*No active student or guardian account/ })).toBeDisabled();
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
    expect(screen.getByRole("button", { name: /Ayaan Ahmed/ })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Sara Ali/ })).toBeNull();
    fireEvent.change(screen.getByPlaceholderText("Search people or students…"), { target: { value: "Sara" } });
    expect(screen.getByRole("button", { name: /Sara Ali/ })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Ayaan Ahmed/ })).toBeNull();
  });

  it("keeps administrator oversight metadata-only", async () => {
    mocks.apiRequest.mockResolvedValue({ success: true, data: [{
      _id: "conversation-1", status: "open", lastMessageAt: "2026-11-10T08:00:00.000Z",
      studentId: { firstName: "Amina", lastName: "Khan" },
      parentUserId: { firstName: "Parent", lastName: "Khan" },
      teacherUserId: { firstName: "Ayaan", lastName: "Ahmed" },
      parentUnreadCount: 1, teacherUnreadCount: 0,
    }] });
    render(<MessagingWorkspace mode="admin" />);
    expect(await screen.findByText("Parent–teacher metadata only. Private message contents are not available through oversight.")).toBeInTheDocument();
    expect(screen.getByText("Amina Khan")).toBeInTheDocument();
    expect(screen.queryByText("Could we discuss homework?")).toBeNull();
  });
});
