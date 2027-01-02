// WL-86: split into ./skeletons/* modules; this barrel keeps the original
// import path and public surface unchanged.
export { CardGrid as CardGridSkeleton } from "./skeletons/app";
export { LoadingRegion, PageHeaderSkeleton, ToolbarSkeleton, AppFrameSkeleton, MyWorkSkeleton, DashboardSkeleton, InboxRowsSkeleton, InboxSkeleton } from "./skeletons/app";
export { OverviewGridSkeleton, ProjectHeaderSkeleton, BoardSkeleton, ListRowsSkeleton, TableRowsSkeleton, TicketRowsSkeleton, ListSkeleton, TimelineBarsSkeleton, TimelineSkeleton, WorkloadGridSkeleton, WorkloadSkeleton, BacklogSkeleton, SprintsSkeleton } from "./skeletons/project";
export { MilestonesSkeleton, StatCardsSkeleton, ProjectOverviewSkeleton, AppCardGridSkeleton, IntegrationsSkeleton, ProjectSettingsSkeleton, ItemDetailSkeleton, TreeSkeleton, SpaceHomeSkeleton, DocSkeleton, SpaceFrameSkeleton } from "./skeletons/pages";
export { FormEditorSkeleton, ResponseRowsSkeleton, ResponseDetailSkeleton, SectionCardSkeleton, SettingsPageSkeleton, SettingsFrameSkeleton, routeFrame, projectViewSkeleton, routeSkeleton, CombinedBoardSkeleton, SearchSkeleton, AutomationsSkeleton, FlowBuilderSkeleton } from "./skeletons/routes";
export type { RouteFrame } from "./skeletons/routes";
