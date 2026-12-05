import { useCallback,useEffect,useMemo,useState } from "react";
import { ActivityIndicator,ScrollView,StyleSheet,Text,TextInput,TouchableOpacity,View } from "react-native";
import { apiRequest } from "../services/apiClient";
import { useAuth } from "../auth/AuthProvider";
import { useTheme } from "../theme/ThemeProvider";
import { radius,spacing } from "../theme/tokens";
const id=v=>String(v?._id||v||"");
const name=v=>[v?.firstName,v?.lastName].filter(Boolean).join(" ")||"School user";
export function TeacherGroupMessagingScreen(){
 const {colors}=useTheme(),s=useMemo(()=>styles(colors),[colors]);
 const {user}=useAuth();
 const [groups,setGroups]=useState([]),[invites,setInvites]=useState([]),[contacts,setContacts]=useState([]),[assignments,setAssignments]=useState([]);
 const [classId,setClassId]=useState(""),[type,setType]=useState(user?.role==="teacher"?"class_group":"staff_group"),[title,setTitle]=useState(""),[description,setDescription]=useState(""),[chosen,setChosen]=useState([]);
 const [active,setActive]=useState(null),[messages,setMessages]=useState([]),[members,setMembers]=useState([]),[reply,setReply]=useState("");
 const [roster,setRoster]=useState([]),[loading,setLoading]=useState(true),[busy,setBusy]=useState(false),[error,setError]=useState(""),[notice,setNotice]=useState("");
 const load=useCallback(async()=>{setLoading(true);setError("");try{
  const [c,i,p]=await Promise.all([apiRequest("/messaging/unified/conversations"),apiRequest("/messaging/unified/invitations"),apiRequest("/messaging/unified/contacts")]);
  if(!c?.success||!i?.success||!p?.success)throw Error("Unable to load group messaging.");
  let assignmentsData=[];
  if(user?.role==="teacher"){
   const a=await apiRequest("/teacher-assignments?status=active");
   if(!a?.success)throw Error("Unable to load assigned classes.");
   assignmentsData=a.data||[];
  }
  setGroups((c.data||[]).filter(x=>["class_group","staff_group"].includes(x.type)));setInvites(i.data||[]);setContacts(p.data||[]);setAssignments(assignmentsData);setClassId(v=>v||id(assignmentsData?.[0]?.classId));
 }catch(e){setError(e.message||"Unable to load groups.");}finally{setLoading(false);}},[user?.role]);
 useEffect(()=>{load();},[load]);
 const assignment=assignments.find(a=>id(a.classId)===classId);
 useEffect(()=>{let live=true;(async()=>{if(!assignment){setRoster([]);return;}try{
  const q=new URLSearchParams({academicYearId:id(assignment.academicYearId),classId:id(assignment.classId),status:"active"});if(assignment.sectionId)q.set("sectionId",id(assignment.sectionId));
  const r=await apiRequest("/enrollments?"+q.toString());if(live)setRoster(r.data||[]);
 }catch{if(live)setRoster([]);}})();return()=>{live=false;};},[assignment]);
 const eligible=contacts.filter(c=>type==="staff_group"?["school_admin","principal","teacher","accountant","librarian","transport_manager"].includes(c.role):c.role==="student"&&(c.studentIds||[]).some(sid=>roster.some(row=>id(row.studentId)===id(sid))));
 const open=async g=>{setActive(g);if(g.type==="class_group")setClassId(id(g.contextId));setMessages([]);setMembers([]);setError("");try{
  const [m,u]=await Promise.all([apiRequest("/messaging/unified/conversations/"+g._id+"/messages"),apiRequest("/messaging/unified/groups/"+g._id+"/members")]);
  if(!m?.success||!u?.success)throw Error("Unable to open group.");setMessages(m.data||[]);setMembers(u.data||[]);await apiRequest("/messaging/unified/conversations/"+g._id+"/read",{method:"PATCH"});
 }catch(e){setError(e.message||"Unable to open group.");}};
 const create=async()=>{if(!title.trim())return setError("Enter a group name.");if(type==="class_group"&&!classId)return setError("Choose an assigned class.");setBusy(true);setError("");try{
  const body={type,title:title.trim(),description:description.trim(),memberIds:chosen,...(type==="class_group"?{contextId:classId}:{})};
  const r=await apiRequest("/messaging/unified/groups",{method:"POST",body});if(!r?.success||!r.data?.conversation?._id)throw Error("Unable to create group.");
  setTitle("");setDescription("");setChosen([]);setNotice("Group created. Members must accept their invitations.");await load();await open(r.data.conversation);
 }catch(e){setError(e.message||"Group creation failed. Check participant eligibility.");}finally{setBusy(false);}};
 const respond=async(item,accept)=>{setBusy(true);try{const r=await apiRequest("/messaging/unified/groups/"+id(item.conversationId)+"/invitation",{method:"PATCH",body:{accept}});if(!r?.success)throw Error("Unable to update invitation.");setNotice(accept?"You joined the group.":"Invitation declined.");await load();}catch(e){setError(e.message||"Invitation update failed.");}finally{setBusy(false);}};
 const invite=async c=>{setBusy(true);try{const r=await apiRequest("/messaging/unified/groups/"+active._id+"/invitations",{method:"POST",body:{targetUserId:id(c.userId),targetRole:c.role}});if(!r?.success)throw Error("Unable to invite participant.");const m=await apiRequest("/messaging/unified/groups/"+active._id+"/members");setMembers(m.data||[]);setNotice("Invitation sent.");await load();}catch(e){setError(e.message||"Participant is not eligible for this group.");}finally{setBusy(false);}};
 const send=async()=>{if(!reply.trim()||!active||active.status!=="open")return;setBusy(true);try{const r=await apiRequest("/messaging/unified/conversations/"+active._id+"/messages",{method:"POST",body:{body:reply.trim()}});if(!r?.success)throw Error("Unable to send message.");setMessages(v=>[...v,r.data]);setReply("");await load();}catch(e){setError(e.message||"Unable to send message.");}finally{setBusy(false);}};
 const leave=async()=>{setBusy(true);try{const r=await apiRequest("/messaging/unified/groups/"+active._id+"/members",{method:"PATCH",body:{action:"leave"}});if(!r?.success)throw Error("Transfer ownership before leaving.");setActive(null);setMessages([]);setMembers([]);setNotice("You left the group.");await load();}catch(e){setError(e.message||"Unable to leave group.");}finally{setBusy(false);}};
 const Btn=({label,onPress,disabled=false,secondary=false})=><TouchableOpacity accessibilityRole="button" onPress={onPress} disabled={disabled} style={[s.btn,secondary&&s.secondary,disabled&&s.disabled]}><Text style={[s.btnText,secondary&&s.secondaryText]}>{label}</Text></TouchableOpacity>;
 const toggle=userId=>setChosen(v=>v.includes(userId)?v.filter(x=>x!==userId):v.length<49?[...v,userId]:v);
 return <View style={s.root}>
  <Text style={s.title}>Group messaging</Text><Text style={s.muted}>Invitations must be accepted. Current school and class eligibility is rechecked by the server.</Text>
  <Btn label="Refresh groups" onPress={load} disabled={loading} secondary/>
  {error?<Text accessibilityRole="alert" style={s.error}>{error}</Text>:null}{notice?<Text accessibilityRole="status" style={s.notice}>{notice}</Text>:null}
  {loading?<ActivityIndicator color={colors.primary}/>:<>
   <View style={s.panel}><Text style={s.heading}>Pending invitations ({invites.length})</Text>{invites.length?invites.map(item=><View key={id(item._id)} style={s.row}><View style={{flex:1}}><Text style={s.name}>{item.conversationId?.title||"Group invitation"}</Text><Text style={s.muted}>{item.conversationId?.type==="class_group"?"Class group":"Staff group"}</Text></View><Btn label="Accept" onPress={()=>respond(item,true)} disabled={busy}/><Btn label="Decline" onPress={()=>respond(item,false)} disabled={busy} secondary/></View>):<Text style={s.muted}>No pending invitations.</Text>}</View>
   <View style={s.panel}><Text style={s.heading}>Create a group</Text><View style={s.row}><Btn label="Class group" onPress={()=>{setType("class_group");setChosen([]);}} disabled={type==="class_group"} secondary/><Btn label="Staff group" onPress={()=>{setType("staff_group");setChosen([]);}} disabled={type==="staff_group"} secondary/></View>
    {type==="class_group"? <><Text style={s.muted}>Assigned class</Text><ScrollView horizontal contentContainerStyle={s.row}>{[...new Map(assignments.map(a=>[id(a.classId),a])).values()].map(a=><TouchableOpacity key={id(a.classId)} onPress={()=>{setClassId(id(a.classId));setChosen([]);}} style={[s.chip,classId===id(a.classId)&&s.selected]}><Text style={s.muted}>{a.classId?.name||"Class"}{a.sectionId?.name?" · "+a.sectionId.name:""}</Text></TouchableOpacity>)}</ScrollView></>:null}
    <TextInput value={title} onChangeText={setTitle} placeholder="Group name" maxLength={160} style={s.input}/><TextInput value={description} onChangeText={setDescription} placeholder="Description (optional)" maxLength={1000} style={s.input}/>
    <Text style={s.muted}>Initial invitees ({chosen.length}/49)</Text><View style={s.roster}>{eligible.map(c=><TouchableOpacity key={id(c.userId)} onPress={()=>toggle(id(c.userId))} style={[s.contact,chosen.includes(id(c.userId))&&s.selected]}><Text style={s.name}>{name(c)}</Text><Text style={s.muted}>{c.role} · {chosen.includes(id(c.userId))?"Selected":"Tap to select"}</Text></TouchableOpacity>)}{!eligible.length?<Text style={s.muted}>No eligible contacts available.</Text>:null}</View>
    <Btn label={busy?"Creating…":"Create group and invite"} onPress={create} disabled={busy||!title.trim()}/>
   </View>
   <View style={s.panel}><Text style={s.heading}>Your groups ({groups.length})</Text>{groups.map(g=><TouchableOpacity key={id(g._id)} onPress={()=>open(g)} style={s.group}><Text style={s.name}>{g.title||"Group conversation"}</Text><Text style={s.muted}>{g.type==="class_group"?"Class group":"Staff group"} · {g.memberCount||0} members · {g.status}</Text><Text style={s.muted}>{g.lastMessagePreview||g.description||"No messages yet"}</Text></TouchableOpacity>)}{!groups.length?<Text style={s.muted}>No groups yet.</Text>:null}</View>
  </>}
  {active?<View style={s.panel}><Text style={s.heading}>{active.title||"Group conversation"}</Text><Text style={s.muted}>Members</Text>
   {members.map(m=><View key={id(m._id)} style={s.member}><Text style={s.name}>{name(m.userId)}</Text><Text style={s.muted}>{m.roleAtJoin} · {m.memberType} · {m.status}</Text></View>)}
   <Text style={s.muted}>Invite eligible contacts</Text>{contacts.filter(c=>!members.some(m=>id(m.userId)===id(c.userId))&&(active.type==="staff_group"?["school_admin","principal","teacher","accountant","librarian","transport_manager"].includes(c.role):c.role==="student"&&(c.studentIds||[]).some(studentId=>roster.some(row=>id(row.studentId)===id(studentId))))).slice(0,30).map(c=><View key={id(c.userId)} style={s.row}><Text style={[s.name,{flex:1}]}>{name(c)} · {c.role}</Text><Btn label="Invite" onPress={()=>invite(c)} disabled={busy} secondary/></View>)}
   <Text style={s.muted}>Messages</Text>{messages.map(m=><View key={id(m._id)} style={s.message}><Text style={s.msg}>{m.body}</Text><Text style={s.muted}>{m.senderRole||"Member"}</Text></View>)}{!messages.length?<Text style={s.muted}>No messages yet.</Text>:null}
   {active.status==="open"? <><TextInput value={reply} onChangeText={setReply} placeholder="Write a group message…" multiline maxLength={5000} style={s.input}/><Btn label={busy?"Sending…":"Send message"} onPress={send} disabled={busy||!reply.trim()}/><Btn label="Leave group" onPress={leave} disabled={busy} secondary/></>:<Text style={s.muted}>This group is closed.</Text>}
  </View>:null}
 </View>;
}
const styles=c=>StyleSheet.create({root:{gap:spacing.md},title:{color:c.ink,fontSize:19,fontWeight:"900"},heading:{color:c.ink,fontSize:15,fontWeight:"900"},muted:{color:c.muted,fontSize:11,lineHeight:16},name:{color:c.ink,fontSize:12,fontWeight:"800"},panel:{backgroundColor:c.surface,borderWidth:1,borderColor:c.border,borderRadius:radius.lg,padding:14,gap:10},row:{flexDirection:"row",alignItems:"center",flexWrap:"wrap",gap:7,borderTopWidth:1,borderTopColor:c.border,paddingTop:8},btn:{backgroundColor:c.primary,borderRadius:radius.md,paddingHorizontal:11,paddingVertical:9},btnText:{color:c.white,fontSize:11,fontWeight:"900"},secondary:{backgroundColor:c.background,borderWidth:1,borderColor:c.border},secondaryText:{color:c.ink},disabled:{opacity:.45},input:{borderWidth:1,borderColor:c.border,borderRadius:radius.md,padding:10,color:c.ink,minHeight:42},chip:{borderWidth:1,borderColor:c.border,borderRadius:radius.pill,padding:8},selected:{backgroundColor:c.primarySoft,borderColor:c.primary},roster:{gap:5,maxHeight:200},contact:{borderWidth:1,borderColor:c.border,borderRadius:radius.md,padding:8},group:{borderTopWidth:1,borderTopColor:c.border,paddingTop:9,gap:3},member:{borderTopWidth:1,borderTopColor:c.border,paddingTop:6},message:{alignSelf:"flex-start",backgroundColor:c.background,borderRadius:radius.md,padding:10,maxWidth:"95%"},msg:{color:c.ink,fontSize:13},error:{color:c.danger,backgroundColor:c.dangerSoft,padding:10,borderRadius:radius.md},notice:{color:c.success,backgroundColor:c.successSoft,padding:10,borderRadius:radius.md}});
