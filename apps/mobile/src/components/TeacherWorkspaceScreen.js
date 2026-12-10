import { useCallback, useEffect, useMemo, useState } from "react";
import { ActivityIndicator, Image, ScrollView, StyleSheet, Text, TextInput, TouchableOpacity, View } from "react-native";
import { apiRequest } from "../services/apiClient";
import { TeacherMessagingScreen } from "./TeacherMessagingScreen";
import { TeacherGroupMessagingScreen } from "./TeacherGroupMessagingScreen";
import { TeacherAnnouncementsScreen } from "./TeacherAnnouncementsScreen";
import { WorkspaceSectionMenu } from "./WorkspaceSectionMenu";
import { useTheme } from "../theme/ThemeProvider";
import { useAuth } from "../auth/AuthProvider";
import { radius, spacing } from "../theme/tokens";

const today = () => { const d = new Date(); return d.getFullYear()+"-"+String(d.getMonth()+1).padStart(2,"0")+"-"+String(d.getDate()).padStart(2,"0"); };
const statuses = ["present", "absent", "late", "excused"];
const id = value => String(value?._id || value || "");
const name = value => [value?.firstName, value?.lastName].filter(Boolean).join(" ") || "Student";

function Chips({ items, value, onChange, s }) {
  return <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={s.chips}>{items.map(item => <TouchableOpacity key={item.value} onPress={() => onChange(item.value)} style={[s.chip, value===item.value && s.chipActive]}><Text style={[s.chipText, value===item.value && s.chipTextActive]}>{item.label}</Text></TouchableOpacity>)}</ScrollView>;
}

export function TeacherWorkspaceScreen() {
  const { colors } = useTheme();
  const { user, schoolContext } = useAuth();
  const s = useMemo(() => createStyles(colors), [colors]);
  const [tab,setTab]=useState("overview");
  const [assignments,setAssignments]=useState([]);
  const [assignmentId,setAssignmentId]=useState("");
  const [students,setStudents]=useState([]);
  const [marks,setMarks]=useState({});
  const [date,setDate]=useState(today());
  const [homework,setHomework]=useState([]);
  const [exams,setExams]=useState([]);
  const [report,setReport]=useState(null);
  const [reportFrom,setReportFrom]=useState("");
  const [reportTo,setReportTo]=useState("");
  const [homeworkTitle,setHomeworkTitle]=useState("");
  const [homeworkInstructions,setHomeworkInstructions]=useState("");
  const [assignedDate,setAssignedDate]=useState(today());
  const [dueDate,setDueDate]=useState(today());
  const [activeHomework,setActiveHomework]=useState("");
  const [submissions,setSubmissions]=useState(null);
  const [reviewDrafts,setReviewDrafts]=useState({});
  const [selectedExam,setSelectedExam]=useState(null);
  const [examRoster,setExamRoster]=useState(null);
  const [examSubjectId,setExamSubjectId]=useState("");
  const [examMarks,setExamMarks]=useState({});
  const [changeReason,setChangeReason]=useState("");
  const [loading,setLoading]=useState(true);
  const [busy,setBusy]=useState(false);
  const [error,setError]=useState("");
  const [notice,setNotice]=useState("");
  const selected=assignments.find(x=>x._id===assignmentId)||assignments[0];
  const scopes=useMemo(()=>{const m=new Map();assignments.forEach(a=>m.set([id(a.academicYearId),id(a.classId),id(a.sectionId)||"all",id(a.subjectId)||"all"].join(":"),a));return [...m.values()];},[assignments]);
  const loadBase=useCallback(async()=>{
    setLoading(true);setError("");
    try {
      const [a,h,e]=await Promise.all([apiRequest("/teacher-assignments?status=active"),apiRequest("/homework"),apiRequest("/examinations")]);
      setAssignments(a.data||[]);setAssignmentId(current=>current||(a.data||[])[0]?._id||"");
      setHomework(h.data||[]);setExams(e.data||[]);
    } catch(err){setError(err.message||"Unable to load teacher workspace.");}
    finally{setLoading(false);}
  },[]);
  useEffect(()=>{loadBase();},[loadBase]);

  const loadStudents=useCallback(async()=>{
    if(!selected)return;
    setLoading(true);setError("");
    try{
      const params=new URLSearchParams({academicYearId:id(selected.academicYearId),classId:id(selected.classId),status:"active"});
      if(selected.sectionId)params.set("sectionId",id(selected.sectionId));
      const r=await apiRequest("/enrollments?"+params.toString());
      setStudents(r.data||[]);
    }catch(err){setError(err.message||"Unable to load assigned students.");setStudents([]);}
    finally{setLoading(false);}
  },[selected]);
  const loadAttendance=useCallback(async()=>{
    if(!selected)return;
    setLoading(true);setError("");setNotice("");
    try{
      const params=new URLSearchParams({date,academicYearId:id(selected.academicYearId),classId:id(selected.classId)});
      if(selected.sectionId)params.set("sectionId",id(selected.sectionId));
      const r=await apiRequest("/attendance?"+params.toString());
      const rows=r.data||[];
      setStudents(rows.map(x=>({studentId:x.student,sectionId:x.section})));
      setMarks(Object.fromEntries(rows.map(x=>[id(x.student),{status:x.attendance?.status||"",remarks:x.attendance?.remarks||""}])));
    }catch(err){setError(err.message||"Unable to load attendance register.");}
    finally{setLoading(false);}
  },[selected,date]);
  useEffect(()=>{if(tab==="students")loadStudents();if(tab==="attendance")loadAttendance();},[tab,loadStudents,loadAttendance]);

  const saveAttendance=async()=>{
    if(!selected||!students.length)return;
    const unmarked=students.filter(x=>!marks[id(x.studentId)]?.status).length;
    if(unmarked){setError(unmarked+" student(s) are still unmarked.");return;}
    setBusy(true);setError("");setNotice("");
    try{
      const body={date,academicYearId:id(selected.academicYearId),classId:id(selected.classId),...(selected.sectionId?{sectionId:id(selected.sectionId)}:{}),records:students.map(x=>({studentId:id(x.studentId),status:marks[id(x.studentId)].status,remarks:marks[id(x.studentId)].remarks||""}))};
      const r=await apiRequest("/attendance",{method:"PUT",body});
      setNotice("Attendance saved for "+(r.savedCount??students.length)+" students.");
    }catch(err){setError(err.message||"Unable to save attendance.");}
    finally{setBusy(false);}
  };
  const loadExamRoster=async exam=>{
    setSelectedExam(exam);setExamRoster(null);setExamMarks({});setError("");setBusy(true);
    try{
      const roster=await apiRequest("/examinations/"+exam._id+"/teacher-roster");
      setExamRoster(roster.data);const first=(roster.data?.subjects||[])[0];setExamSubjectId(first?._id||"");
      if(first){const existing=await apiRequest("/examinations/"+exam._id+"/marks?examSubjectId="+encodeURIComponent(first._id));setExamMarks(Object.fromEntries((existing.data||[]).map(mark=>[id(mark.enrollmentId),{value:mark.absent?"":String(mark.marksObtained??""),absent:Boolean(mark.absent),remarks:mark.remarks||"",existing:true}])));}
    }catch(err){setError(err.message||"Unable to load examination roster.");}
    finally{setBusy(false);}
  };
  const changeExamSubject=async subjectId=>{
    setExamSubjectId(subjectId);setExamMarks({});if(!selectedExam)return;
    setBusy(true);setError("");
    try{const r=await apiRequest("/examinations/"+selectedExam._id+"/marks?examSubjectId="+encodeURIComponent(subjectId));setExamMarks(Object.fromEntries((r.data||[]).map(mark=>[id(mark.enrollmentId),{value:mark.absent?"":String(mark.marksObtained??""),absent:Boolean(mark.absent),remarks:mark.remarks||"",existing:true}])));}
    catch(err){setError(err.message||"Unable to load existing marks.");}
    finally{setBusy(false);}
  };
  const saveExamMarks=async()=>{
    if(!selectedExam||!examSubjectId)return;
    const entries=(examRoster?.enrollments||[]).filter(enrollment=>examMarks[id(enrollment._id)]?.absent||examMarks[id(enrollment._id)]?.value!=="");
    if(!entries.length){setError("Enter marks or mark at least one student absent.");return;}
    if(entries.some(enrollment=>examMarks[id(enrollment._id)]?.existing)&&changeReason.trim().length<5){setError("A change reason of at least 5 characters is required when changing existing marks.");return;}
    setBusy(true);setError("");setNotice("");
    try{
      await apiRequest("/examinations/"+selectedExam._id+"/marks",{method:"POST",body:{marks:entries.map(enrollment=>({examSubjectId,enrollmentId:id(enrollment._id),marksObtained:examMarks[id(enrollment._id)]?.absent?null:examMarks[id(enrollment._id)]?.value,absent:Boolean(examMarks[id(enrollment._id)]?.absent),remarks:examMarks[id(enrollment._id)]?.remarks||""})),...(changeReason.trim()?{changeReason:changeReason.trim()}:{})}});
      setNotice("Examination marks saved.");setChangeReason("");await loadExamRoster(selectedExam);
    }catch(err){setError(err.message||"Unable to save examination marks.");}
    finally{setBusy(false);}
  };
  const createHomework=async()=>{
    if(!selected||!homeworkTitle.trim()||!homeworkInstructions.trim()){setError("Choose an assignment and enter a title and instructions.");return;}
    setBusy(true);setError("");setNotice("");
    try{
      const body={academicYearId:id(selected.academicYearId),classId:id(selected.classId),sectionId:selected.sectionId?id(selected.sectionId):null,subjectId:id(selected.subjectId),title:homeworkTitle.trim(),instructions:homeworkInstructions.trim(),assignedDate,dueDate,status:"published"};
      const r=await apiRequest("/homework",{method:"POST",body});
      setHomework(items=>[r.data,...items]);setHomeworkTitle("");setHomeworkInstructions("");setNotice("Homework published to the assigned class.");
    }catch(err){setError(err.message||"Unable to create homework.");}
    finally{setBusy(false);}
  };
  const loadSubmissions=async homeworkId=>{
    setActiveHomework(homeworkId);setBusy(true);setError("");
    try{const r=await apiRequest("/homework/"+homeworkId+"/submissions");setSubmissions(r);}
    catch(err){setError(err.message||"Unable to load submissions.");setSubmissions(null);}
    finally{setBusy(false);}
  };
  const reviewSubmission=async(homeworkId,submissionId)=>{
    const draft=reviewDrafts[submissionId]||{};setBusy(true);setError("");setNotice("");
    try{
      await apiRequest("/homework/"+homeworkId+"/submissions/"+submissionId+"/review",{method:"PATCH",body:{marksObtained:draft.marks||"",maxMarks:draft.max||"",feedback:draft.feedback||""}});
      setNotice("Submission reviewed.");await loadSubmissions(homeworkId);
    }catch(err){setError(err.message||"Unable to review submission.");}
    finally{setBusy(false);}
  };
  const runReport=async()=>{
    if(!selected)return;
    setBusy(true);setError("");
    try{
      const year=selected.academicYearId;
      const from=reportFrom||(year?.startDate?new Date(year.startDate).toISOString().slice(0,10):date);
      const yearEnd=year?.endDate?new Date(year.endDate).toISOString().slice(0,10):date;
      const to=reportTo||(yearEnd<today()?yearEnd:today());
      if(!from||!to||from>to){setError("Choose a valid report date range.");setBusy(false);return;}
      const params=new URLSearchParams({academicYearId:id(year),classId:id(selected.classId),from,to});
      const r=await apiRequest("/attendance/reports?"+params.toString());
      setReport(r);
    }catch(err){setError(err.message||"Unable to load class report.");}
    finally{setBusy(false);}
  };
  const retryCurrentTab=async()=>{
    if(tab==="attendance")return loadAttendance();
    if(tab==="students")return loadStudents();
    if(tab==="homework")return activeHomework?loadSubmissions(activeHomework):loadBase();
    if(tab==="exams")return selectedExam?loadExamRoster(selectedExam):loadBase();
    if(tab==="reports")return runReport();
    if(tab==="announcements"||tab==="messages"||tab==="groups")return loadBase();
    return loadBase();
  };
  const tabs=[["overview","Dashboard"],["attendance","Attendance"],["students","My students"],["homework","Homework"],["exams","Exams"],["reports","Reports"],["announcements","Announcements"],["messages","Private messages"],["groups","Groups"]];
  const assignmentLabel=a=>(a.classId?.name||"Class")+(a.sectionId?.name?" · "+a.sectionId.name:" · All sections")+" — "+(a.subjectId?.name||"Subject");
  return <ScrollView contentContainerStyle={s.page}>
    <View style={s.welcomeBanner}>
      <View style={s.bannerCopy}>
        <Text style={s.bannerKicker}>{schoolContext?.school?.name || "YOUR SCHOOL"} · TEACHER PORTAL</Text>
        <Text style={s.bannerTitle}>Hello, {user?.firstName || "Teacher"} 👋</Text>
        <Text style={s.bannerSubtitle}>Your classes, students and teaching tasks—all in one place.</Text>
      </View>
      {schoolContext?.school?.branding?.logoUrl ? <Image source={{ uri: schoolContext.school.branding.logoUrl }} style={s.bannerLogo} resizeMode="contain"/> : null}
    </View>
    <WorkspaceSectionMenu title="Teacher workspace" colors={colors} items={tabs.map(([value,label])=>({value,label}))} value={tab} onChange={v=>{setTab(v);setError("");setNotice("");}}/>
    {error?<View style={s.alert}><Text style={s.error}>{error}</Text><TouchableOpacity onPress={retryCurrentTab}><Text style={s.action}>Try again</Text></TouchableOpacity></View>:null}
    {notice?<View style={s.notice}><Text style={s.success}>{notice}</Text></View>:null}
    {tab!=="exams"&&tab!=="messages"&&scopes.length>0?<View style={s.panel}><Text style={s.label}>Assigned class and subject</Text><Chips s={s} items={scopes.map(a=>({value:a._id,label:assignmentLabel(a)}))} value={selected?._id||""} onChange={v=>{setAssignmentId(v);setReport(null);}}/></View>:null}
    {loading?<View style={s.loading}><ActivityIndicator color={colors.primary}/><Text style={s.muted}>Loading…</Text></View>:null}
    {tab==="overview"&&!loading?<View style={s.dashboardWrap}>
      <View style={s.dashboardHeading}><Text style={s.dashboardEyebrow}>TEACHING OVERVIEW</Text><Text style={s.dashboardTitle}>Your teaching at a glance</Text><Text style={s.dashboardSubtitle}>Classes, learning tasks and your next actions in one place.</Text></View>
      <View style={s.dashboardIdentity}><View style={s.dashboardAvatar}><Text style={s.dashboardAvatarText}>{[user?.firstName,user?.lastName].filter(Boolean).map(part=>part[0]).join("").toUpperCase()||"T"}</Text></View><View style={s.dashboardIdentityCopy}><Text style={s.dashboardName}>{[user?.firstName,user?.lastName].filter(Boolean).join(" ")||"Teacher"}</Text><Text style={s.dashboardMeta}>{schoolContext?.school?.name||"School workspace"} · {scopes.length} active teaching assignment{scopes.length===1?"":"s"}</Text></View></View>
      <View style={s.dashboardMetrics}>
        <View style={s.dashboardMetric}><Text style={s.dashboardMetricLabel}>ASSIGNMENTS</Text><Text style={s.dashboardMetricValue}>{assignments.length}</Text><Text style={s.dashboardMetricHint}>Active teaching scopes</Text></View>
        <View style={s.dashboardMetric}><Text style={s.dashboardMetricLabel}>CLASSES</Text><Text style={s.dashboardMetricValue}>{new Set(assignments.map(item=>id(item.classId))).size}</Text><Text style={s.dashboardMetricHint}>Assigned classes</Text></View>
        <View style={s.dashboardMetric}><Text style={s.dashboardMetricLabel}>HOMEWORK</Text><Text style={s.dashboardMetricValue}>{homework.length}</Text><Text style={s.dashboardMetricHint}>Published assignments</Text></View>
        <View style={s.dashboardMetric}><Text style={s.dashboardMetricLabel}>EXAMINATIONS</Text><Text style={s.dashboardMetricValue}>{exams.length}</Text><Text style={s.dashboardMetricHint}>Available exams</Text></View>
      </View>
      <View style={s.panel}><View style={s.dashboardPanelHeading}><View style={{flex:1,gap:4}}><Text style={s.panelTitle}>My assigned classes</Text><Text style={s.muted}>Teaching responsibilities set by your school.</Text></View><Text style={s.dashboardCount}>{scopes.length}</Text></View>
        {scopes.slice(0,4).map(item=><View key={item._id} style={s.dashboardAssignment}><View style={s.dashboardAssignmentIcon}><Text style={s.dashboardAssignmentIconText}>{(item.subjectId?.name||"S").slice(0,1).toUpperCase()}</Text></View><View style={{flex:1,gap:3}}><Text style={s.name}>{item.classId?.name||"Class"}{item.sectionId?.name?" · "+item.sectionId.name:" · All sections"}</Text><Text style={s.muted}>{item.subjectId?.name||"Subject"} · {item.academicYearId?.name||"Academic year"}</Text></View></View>)}
        {!scopes.length?<Text style={s.muted}>No active teaching assignments found. Contact your school administrator.</Text>:null}
      </View>
      <View style={s.panel}><Text style={s.panelTitle}>Quick actions</Text><Text style={s.muted}>Jump straight into your daily teaching tasks.</Text>
        <View style={s.dashboardActions}>
          <TouchableOpacity style={s.dashboardAction} onPress={()=>setTab("attendance")}><Text style={s.dashboardActionIcon}>✓</Text><Text style={s.dashboardActionText}>Mark attendance</Text><Text style={s.dashboardActionArrow}>›</Text></TouchableOpacity>
          <TouchableOpacity style={s.dashboardAction} onPress={()=>setTab("students")}><Text style={s.dashboardActionIcon}>♙</Text><Text style={s.dashboardActionText}>View students</Text><Text style={s.dashboardActionArrow}>›</Text></TouchableOpacity>
          <TouchableOpacity style={s.dashboardAction} onPress={()=>setTab("homework")}><Text style={s.dashboardActionIcon}>▤</Text><Text style={s.dashboardActionText}>Manage homework</Text><Text style={s.dashboardActionArrow}>›</Text></TouchableOpacity>
          <TouchableOpacity style={s.dashboardAction} onPress={()=>setTab("exams")}><Text style={s.dashboardActionIcon}>◎</Text><Text style={s.dashboardActionText}>Enter exam marks</Text><Text style={s.dashboardActionArrow}>›</Text></TouchableOpacity>
          <TouchableOpacity style={s.dashboardAction} onPress={()=>setTab("reports")}><Text style={s.dashboardActionIcon}>▥</Text><Text style={s.dashboardActionText}>Attendance reports</Text><Text style={s.dashboardActionArrow}>›</Text></TouchableOpacity>
        </View>
      </View>
    </View>:null}
    {tab==="attendance"&&!loading?<View style={s.panel}>
      <Text style={s.panelTitle}>Daily attendance</Text>
      <Text style={s.label}>Date (YYYY-MM-DD)</Text><TextInput value={date} onChangeText={setDate} style={s.input} placeholder="YYYY-MM-DD"/>
      <TouchableOpacity style={s.secondary} onPress={loadAttendance}><Text style={s.secondaryText}>Load register</Text></TouchableOpacity>
      <Text style={s.muted}>{students.length} assigned students · {students.filter(x=>marks[id(x.studentId)]?.status).length} marked</Text>
      {students.map(row=>{const student=row.studentId;const key=id(student);return <View key={key} style={s.studentRow}><View style={{flex:1}}><Text style={s.name}>{name(student)}</Text><Text style={s.muted}>{student?.admissionNumber||"—"}{row.sectionId?.name?" · "+row.sectionId.name:""}</Text></View><View style={s.statusWrap}>{statuses.map(status=><TouchableOpacity key={status} onPress={()=>setMarks(m=>({...m,[key]:{...m[key],status}}))} style={[s.status,marks[key]?.status===status&&s.statusActive]}><Text style={[s.statusText,marks[key]?.status===status&&s.statusTextActive]}>{status}</Text></TouchableOpacity>)}</View></View>})}
      {students.length>0?<><TouchableOpacity style={s.secondary} onPress={()=>setMarks(Object.fromEntries(students.map(x=>[id(x.studentId),{...marks[id(x.studentId)],status:"present"}])))}><Text style={s.secondaryText}>Mark all present</Text></TouchableOpacity><TouchableOpacity disabled={busy} style={s.primary} onPress={saveAttendance}><Text style={s.primaryText}>{busy?"Saving…":"Save attendance"}</Text></TouchableOpacity></>:<Text style={s.muted}>No students found for this assignment.</Text>}
    </View>:null}
    {tab==="students"&&!loading?<View style={s.panel}><View style={s.rosterHeading}><View style={{flex:1,gap:4}}><Text style={s.panelTitle}>My students</Text><Text style={s.muted}>Students enrolled in your assigned class and section.</Text></View><View style={s.rosterCount}><Text style={s.rosterCountValue}>{students.length}</Text><Text style={s.rosterCountLabel}>STUDENTS</Text></View></View>{students.map(row=>{const student=row.studentId;return <View key={row._id} style={s.rosterCard}><View style={s.rosterAvatar}><Text style={s.rosterAvatarText}>{[student?.firstName,student?.lastName].filter(Boolean).map(part=>part[0]).join("").toUpperCase()||"S"}</Text></View><View style={s.rosterInfo}><Text style={s.name}>{name(student)}</Text><Text style={s.rosterMeta}>{student?.admissionNumber||"No admission number"} · {row.sectionId?.name||"No section"}</Text></View><View style={[s.rosterStatus,row.status==="active"&&s.rosterStatusActive]}><Text style={[s.rosterStatusText,row.status==="active"&&s.rosterStatusTextActive]}>{row.status||"active"}</Text></View></View>})}{!students.length?<View style={s.rosterEmpty}><Text style={s.name}>No students found</Text><Text style={s.muted}>No active students are enrolled in this assigned class and section.</Text></View>:null}</View>:null}
    {tab==="homework"?<><View style={s.panel}><Text style={s.panelTitle}>Create homework</Text><Text style={s.muted}>Publish work for the selected assigned class and subject.</Text><TextInput value={homeworkTitle} onChangeText={setHomeworkTitle} style={s.input} placeholder="Homework title"/><TextInput value={homeworkInstructions} onChangeText={setHomeworkInstructions} style={[s.input,{minHeight:90,textAlignVertical:"top"}]} multiline placeholder="Instructions for students"/><Text style={s.label}>Assigned date (YYYY-MM-DD)</Text><TextInput value={assignedDate} onChangeText={setAssignedDate} style={s.input}/><Text style={s.label}>Due date (YYYY-MM-DD)</Text><TextInput value={dueDate} onChangeText={setDueDate} style={s.input}/><TouchableOpacity disabled={busy||!selected} style={s.primary} onPress={createHomework}><Text style={s.primaryText}>{busy?"Saving…":"Publish homework"}</Text></TouchableOpacity></View><View style={s.panel}><Text style={s.panelTitle}>Homework & submissions</Text>{homework.map(item=><View key={item._id} style={s.studentRow}><View style={{flex:1}}><Text style={s.name}>{item.title}</Text><Text style={s.muted}>{item.classId?.name||"Class"} · {item.subjectId?.name||"Subject"} · Due {item.dueDate?new Date(item.dueDate).toLocaleDateString():"—"}</Text></View><TouchableOpacity onPress={()=>loadSubmissions(item._id)} style={s.secondary}><Text style={s.secondaryText}>Review</Text></TouchableOpacity></View>)}{!homework.length?<Text style={s.muted}>No homework assignments yet.</Text>:null}{submissions&&activeHomework?<><Text style={s.name}>Submission summary: {submissions.summary?.submitted||0} submitted · {submissions.summary?.pending||0} pending · {submissions.summary?.reviewed||0} reviewed</Text>{(submissions.data||[]).map(item=><View key={item._id} style={s.studentRow}><Text style={s.name}>{name(item.studentId)} · {item.status}</Text><Text style={s.muted}>{item.answer||"No written answer"}</Text>{item.status==="submitted"?<><TextInput style={s.input} placeholder="Marks obtained (optional)" keyboardType="decimal-pad" value={reviewDrafts[item._id]?.marks||""} onChangeText={v=>setReviewDrafts(d=>({...d,[item._id]:{...d[item._id],marks:v}}))}/><TextInput style={s.input} placeholder="Maximum marks (optional)" keyboardType="decimal-pad" value={reviewDrafts[item._id]?.max||""} onChangeText={v=>setReviewDrafts(d=>({...d,[item._id]:{...d[item._id],max:v}}))}/><TextInput style={s.input} placeholder="Feedback" value={reviewDrafts[item._id]?.feedback||""} onChangeText={v=>setReviewDrafts(d=>({...d,[item._id]:{...d[item._id],feedback:v}}))}/><TouchableOpacity disabled={busy} style={s.secondary} onPress={()=>reviewSubmission(activeHomework,item._id)}><Text style={s.secondaryText}>Submit review</Text></TouchableOpacity></>:<Text style={s.muted}>Reviewed · {item.marksObtained==null?"No marks":item.marksObtained+" / "+item.maxMarks}</Text>}</View>)}</>:null}</View></>:null}
    {tab==="exams"?<><View style={s.panel}><Text style={s.panelTitle}>Examinations</Text><Text style={s.muted}>Select an examination to enter marks for your assigned subjects and students.</Text>{exams.map(item=><TouchableOpacity key={item._id} onPress={()=>loadExamRoster(item)} style={s.studentRow}><View style={{flex:1}}><Text style={s.name}>{item.name}</Text><Text style={s.muted}>{item.status} · {item.startDate?new Date(item.startDate).toLocaleDateString():"Schedule not set"}</Text></View><Text style={s.badge}>Open</Text></TouchableOpacity>)}{!exams.length?<Text style={s.muted}>No examinations available.</Text>:null}</View>{selectedExam&&examRoster?<View style={s.panel}><Text style={s.panelTitle}>{selectedExam.name} · Marks entry</Text><Chips s={s} items={(examRoster.subjects||[]).map(item=>({value:item._id,label:(item.subjectId?.name||"Subject")+" · Max "+item.maxMarks}))} value={examSubjectId} onChange={changeExamSubject}/>{(examRoster.enrollments||[]).map(enrollment=>{const student=enrollment.studentId;const key=id(enrollment._id);const draft=examMarks[key]||{};return <View key={key} style={s.studentRow}><Text style={s.name}>{name(student)}</Text><Text style={s.muted}>{student?.admissionNumber||"—"} · {enrollment.sectionId?.name||"No section"}</Text><TextInput style={s.input} keyboardType="decimal-pad" editable={!draft.absent} value={draft.value||""} placeholder="Marks obtained" onChangeText={value=>setExamMarks(m=>({...m,[key]:{...m[key],value,absent:false}}))}/><TouchableOpacity style={s.secondary} onPress={()=>setExamMarks(m=>({...m,[key]:{...m[key],absent:!m[key]?.absent,value:""}}))}><Text style={s.secondaryText}>{draft.absent?"Unmark absent":"Mark absent"}</Text></TouchableOpacity></View>})}<TextInput style={s.input} value={changeReason} onChangeText={setChangeReason} placeholder="Reason required when changing existing marks"/><TouchableOpacity disabled={busy} style={s.primary} onPress={saveExamMarks}><Text style={s.primaryText}>{busy?"Saving…":"Save marks"}</Text></TouchableOpacity></View>:null}</>:null}
    {tab==="reports"?<View style={s.panel}><Text style={s.panelTitle}>My class reports</Text><Text style={s.muted}>Attendance summaries for your assigned class.</Text><Text style={s.label}>From date (YYYY-MM-DD)</Text><TextInput style={s.input} value={reportFrom} onChangeText={setReportFrom} placeholder={selected?.academicYearId?.startDate?new Date(selected.academicYearId.startDate).toISOString().slice(0,10):"YYYY-MM-DD"}/><Text style={s.label}>To date (YYYY-MM-DD)</Text><TextInput style={s.input} value={reportTo} onChangeText={setReportTo} placeholder={today()}/><TouchableOpacity style={s.primary} disabled={busy||!selected} onPress={runReport}><Text style={s.primaryText}>{busy?"Loading…":"Generate attendance report"}</Text></TouchableOpacity>{report?<><Text style={s.name}>Attendance report</Text><Text style={s.muted}>Marked records: {report.summary?.marked??0} · Students: {report.summary?.students??0} · Attendance: {report.summary?.percentage==null?"—":report.summary.percentage+"%"}</Text>{(report.summary?.byStatus||[]).map(x=><Text key={x.status} style={s.muted}>{x.status}: {x.count}</Text>)}</>:null}</View>:null}
    {tab==="announcements"?<TeacherAnnouncementsScreen/>:null}{tab==="messages"?<TeacherMessagingScreen/>:null}{tab==="groups"?<TeacherGroupMessagingScreen/>:null}
    {scopes.length===0&&!loading?<View style={s.panel}><Text style={s.panelTitle}>No active teaching assignments</Text><Text style={s.muted}>Your school administrator needs to assign your classes and subjects.</Text></View>:null}
  </ScrollView>;
}
const createStyles=(colors)=>StyleSheet.create({page:{padding:spacing.lg,paddingBottom:36,gap:spacing.md},heading:{gap:5},kicker:{color:colors.accent,fontSize:11,fontWeight:"900",letterSpacing:1.2},title:{color:colors.ink,fontSize:27,fontWeight:"900",letterSpacing:-0.6},muted:{color:colors.muted,fontSize:13},chips:{gap:7,paddingVertical:4},chip:{borderWidth:1,borderColor:colors.border,borderRadius:radius.pill,paddingHorizontal:12,paddingVertical:9},chipActive:{backgroundColor:colors.primary,borderColor:colors.primary},chipText:{fontSize:12,color:colors.muted,fontWeight:"700"},chipTextActive:{color:colors.white},panel:{backgroundColor:colors.surface,borderWidth:1,borderColor:colors.border,borderRadius:22,padding:17,gap:13},panelTitle:{color:colors.ink,fontSize:18,fontWeight:"900"},label:{color:colors.muted,fontSize:12,fontWeight:"800"},input:{borderWidth:1,borderColor:colors.border,borderRadius:radius.md,padding:11,color:colors.ink},secondary:{backgroundColor:colors.primarySoft,borderRadius:radius.md,padding:12,alignItems:"center"},secondaryText:{color:colors.primary,fontWeight:"800"},primary:{backgroundColor:colors.primary,borderRadius:radius.md,padding:14,alignItems:"center"},primaryText:{color:colors.white,fontWeight:"900"},studentRow:{borderTopWidth:1,borderTopColor:colors.border,paddingTop:12,gap:8},name:{color:colors.ink,fontSize:13,fontWeight:"800"},statusWrap:{flexDirection:"row",gap:5,flexWrap:"wrap"},status:{borderWidth:1,borderColor:colors.border,borderRadius:8,paddingHorizontal:8,paddingVertical:7},statusActive:{backgroundColor:colors.primarySoft,borderColor:colors.primary},statusText:{fontSize:10,color:colors.muted,fontWeight:"700"},statusTextActive:{color:colors.primary},badge:{color:colors.primary,fontSize:11,fontWeight:"800"},loading:{padding:24,alignItems:"center",gap:8},alert:{padding:13,backgroundColor: colors.dangerSoft,borderRadius:radius.md,gap:6},error:{color:colors.danger},action:{color:colors.primary,fontWeight:"800"},notice:{padding:12,backgroundColor: colors.successSoft,borderRadius:radius.md},success:{color:colors.success,fontWeight:"800"},welcomeBanner:{minHeight:150,backgroundColor:colors.primary,borderRadius:22,padding:20,overflow:"hidden",flexDirection:"row",alignItems:"center",justifyContent:"space-between",gap:12,shadowColor:colors.primaryStrong,shadowOpacity:0.18,shadowRadius:14,shadowOffset:{width:0,height:6},elevation:3},bannerCopy:{flex:1,gap:7},bannerKicker:{color:colors.white,fontSize:9,fontWeight:"900",letterSpacing:1.05,opacity:0.86},bannerTitle:{color:colors.white,fontSize:27,fontWeight:"900",letterSpacing:-0.7},bannerSubtitle:{color:colors.white,fontSize:12,lineHeight:18,opacity:0.92},bannerLogo:{width:52,height:52,borderRadius:14,backgroundColor:"#FFFFFF",padding:5},rosterHeading:{flexDirection:"row",alignItems:"center",gap:12,paddingBottom:12,borderBottomWidth:1,borderBottomColor:colors.border},rosterCount:{minWidth:66,alignItems:"center",paddingLeft:12,borderLeftWidth:1,borderLeftColor:colors.border},rosterCountValue:{fontSize:25,fontWeight:"900",color:colors.ink},rosterCountLabel:{fontSize:8,fontWeight:"900",letterSpacing:0.8,color:colors.muted},rosterCard:{flexDirection:"row",alignItems:"center",gap:11,paddingVertical:13,borderBottomWidth:1,borderBottomColor:colors.border},rosterAvatar:{width:40,height:40,borderRadius:13,backgroundColor:colors.primarySoft,alignItems:"center",justifyContent:"center"},rosterAvatarText:{color:colors.primary,fontSize:13,fontWeight:"900"},rosterInfo:{flex:1,gap:4},rosterMeta:{color:colors.muted,fontSize:10},rosterStatus:{paddingHorizontal:9,paddingVertical:5,borderRadius:20,backgroundColor:colors.surfaceMuted},rosterStatusActive:{backgroundColor:colors.primarySoft},rosterStatusText:{color:colors.muted,fontSize:9,fontWeight:"800",textTransform:"capitalize"},rosterStatusTextActive:{color:colors.primary},dashboardWrap:{gap:spacing.md},dashboardHeading:{gap:5,paddingVertical:4},dashboardEyebrow:{color:colors.primary,fontSize:9,fontWeight:"900",letterSpacing:1.4},dashboardTitle:{color:colors.ink,fontSize:25,fontWeight:"900",letterSpacing:-0.7},dashboardSubtitle:{color:colors.muted,fontSize:12,lineHeight:18},dashboardIdentity:{flexDirection:"row",alignItems:"center",gap:12,padding:14,borderWidth:1,borderColor:colors.border,borderRadius:16,backgroundColor:colors.surface},dashboardAvatar:{width:44,height:44,borderRadius:14,alignItems:"center",justifyContent:"center",backgroundColor:colors.primarySoft},dashboardAvatarText:{color:colors.primary,fontSize:16,fontWeight:"900"},dashboardIdentityCopy:{flex:1,gap:4},dashboardName:{color:colors.ink,fontSize:14,fontWeight:"900"},dashboardMeta:{color:colors.muted,fontSize:10,lineHeight:15},dashboardMetrics:{flexDirection:"row",flexWrap:"wrap",gap:9},dashboardMetric:{flexGrow:1,flexBasis:"44%",minWidth:"44%",padding:13,gap:5,borderWidth:1,borderColor:colors.border,borderRadius:15,backgroundColor:colors.surface},dashboardMetricLabel:{color:colors.muted,fontSize:8,fontWeight:"900",letterSpacing:0.8},dashboardMetricValue:{color:colors.primary,fontSize:23,fontWeight:"900"},dashboardMetricHint:{color:colors.muted,fontSize:10},dashboardPanelHeading:{flexDirection:"row",alignItems:"center",gap:10},dashboardCount:{minWidth:34,padding:8,borderRadius:10,overflow:"hidden",textAlign:"center",color:colors.primary,backgroundColor:colors.primarySoft,fontWeight:"900"},dashboardAssignment:{flexDirection:"row",alignItems:"center",gap:11,paddingVertical:12,borderTopWidth:1,borderTopColor:colors.border},dashboardAssignmentIcon:{width:36,height:36,borderRadius:11,alignItems:"center",justifyContent:"center",backgroundColor:colors.primarySoft},dashboardAssignmentIconText:{color:colors.primary,fontWeight:"900"},dashboardActions:{gap:8},dashboardAction:{minHeight:48,flexDirection:"row",alignItems:"center",gap:10,paddingHorizontal:12,borderWidth:1,borderColor:colors.border,borderRadius:11,backgroundColor:colors.surface},dashboardActionIcon:{width:27,height:27,textAlign:"center",textAlignVertical:"center",overflow:"hidden",borderRadius:8,color:colors.primary,backgroundColor:colors.primarySoft,fontWeight:"900"},dashboardActionText:{flex:1,color:colors.ink,fontSize:12,fontWeight:"800"},dashboardActionArrow:{color:colors.primary,fontSize:22,fontWeight:"700"},rosterEmpty:{paddingVertical:20,gap:5}});
