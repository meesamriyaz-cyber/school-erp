import { describe, expect, it, vi } from "vitest";
const mocks=vi.hoisted(()=>({enrollmentFind:vi.fn(),userFind:vi.fn(),resolveStudents:vi.fn()}));
vi.mock("../models/Enrollment.js",()=>({default:{find:mocks.enrollmentFind}}));
vi.mock("../models/User.js",()=>({default:{find:mocks.userFind}}));
vi.mock("../services/notificationRecipientResolver.js",()=>({resolveStudentScopedRecipients:mocks.resolveStudents}));
import {broadcastLimits,resolveBroadcastAudience} from "../services/broadcastService.js";
const chain=value=>({select:vi.fn().mockReturnThis(),limit:vi.fn().mockReturnThis(),lean:vi.fn().mockResolvedValue(value)});
describe("broadcast audience resolution",()=>{
 it("tenant scopes school-wide teacher audiences and deduplicates recipients",async()=>{
  mocks.enrollmentFind.mockReturnValue(chain([]));mocks.userFind.mockReturnValue(chain([{_id:"teacher-1"},{_id:"teacher-1"}]));
  const result=await resolveBroadcastAudience({tenantId:"tenant-1",audience:{scope:"school",roles:["teacher"]}});
  expect(mocks.enrollmentFind).toHaveBeenCalledWith({tenantId:"tenant-1",status:"active"});
  expect(mocks.userFind).toHaveBeenCalledWith({tenantId:"tenant-1",role:"teacher",status:"active"});
  expect(result).toHaveLength(1);expect(result[0].recipientRole).toBe("teacher");
 });
 it("limits class audiences to active tenant enrollments and selected roles",async()=>{
  mocks.enrollmentFind.mockReturnValue(chain([{_id:"enrollment-1"}]));
  mocks.resolveStudents.mockResolvedValue([{recipientUserId:"student-user",recipientRole:"student",relatedStudentIds:["student-1"]},{recipientUserId:"parent-user",recipientRole:"parent",relatedStudentIds:["student-1"]}]);
  const result=await resolveBroadcastAudience({tenantId:"tenant-1",audience:{scope:"class",academicYearId:"year-1",classId:"class-1",roles:["parent"]}});
  expect(mocks.enrollmentFind).toHaveBeenCalledWith({tenantId:"tenant-1",status:"active",academicYearId:"year-1",classId:"class-1"});
  expect(mocks.resolveStudents).toHaveBeenCalledWith({tenantId:"tenant-1",enrollmentIds:["enrollment-1"]});
  expect(result.map(x=>x.recipientUserId)).toEqual(["parent-user"]);
 });
 it("includes active leadership and employed staff in school-wide broadcasts",async()=>{
  const staffFind=vi.fn().mockReturnValue(chain(["staff-user"]));
  const staffUsers=[{_id:"principal-user"},{_id:"admin-user"},{_id:"staff-user"}];
  mocks.enrollmentFind.mockReturnValue(chain([]));
  mocks.userFind.mockReturnValue(chain(staffUsers));
  const result=await resolveBroadcastAudience({tenantId:"tenant-1",audience:{scope:"school",roles:["principal","school_admin","accountant"]}});
  expect(result.map(x=>x.recipientRole).sort()).toEqual(["accountant","principal","school_admin"]);
 });
 it("resolves class-scoped teacher recipients from current class assignments",async()=>{
  mocks.enrollmentFind.mockReturnValue(chain([]));
  mocks.userFind.mockReturnValue(chain([{_id:"assigned-teacher"}]));
  const result=await resolveBroadcastAudience({tenantId:"tenant-1",audience:{scope:"class",academicYearId:"year-1",classId:"class-1",roles:["teacher"]}});
  expect(result).toHaveLength(1);
 });
 it("rejects audience snapshots beyond the hard safety cap",async()=>{
  mocks.enrollmentFind.mockReturnValue(chain(Array.from({length:10001},(_,i)=>({_id:String(i)}))));
  await expect(resolveBroadcastAudience({tenantId:"tenant-1",audience:{scope:"school",roles:["student"]}})).rejects.toMatchObject({statusCode:400});
  expect(mocks.resolveStudents).not.toHaveBeenCalled();
 });
 it("keeps fan-out bounded",()=>expect(broadcastLimits).toEqual({maxRecipients:10000,chunkSize:500}));
});
