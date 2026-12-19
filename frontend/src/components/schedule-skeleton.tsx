import { Skeleton } from "./ui/skeleton";

export function ScheduleSkeleton() {
  const columns = ["Session / Client", "Trainer", "Date and time", "Duration", "Status", "Actions"];
  return (
    <div aria-hidden="true">
      <table className="schedule-skeleton">
        <thead>
          <tr>
            {columns.map((column) => <th key={column}>{column}</th>)}
          </tr>
        </thead>
        <tbody>
          {Array.from({ length: 4 }, (_, index) => (
            <tr key={index}>
              <td data-label={columns[0]}>
                <div className="session-cell">
                  <Skeleton className="skeleton-round" width="31px" height="31px" />
                  <span className="skeleton-stack grid gap-1.25 min-w-0 w-[clamp(70px,_12vw,_140px)]">
                    <Skeleton width="100%" />
                    <Skeleton width="62%" height="8px" />
                  </span>
                </div>
              </td>
              <td data-label={columns[1]}><Skeleton width="82px" /></td>
              <td data-label={columns[2]}>
                <span className="skeleton-stack grid gap-1.25 min-w-0">
                  <Skeleton width="74px" />
                  <Skeleton width="49px" height="8px" />
                </span>
              </td>
              <td data-label={columns[3]}><Skeleton width="43px" /></td>
              <td data-label={columns[4]}><Skeleton width="88px" height="28px" /></td>
              <td>
                <div className="row-actions">
                  {[0, 1, 2].map((action) => (
                    <Skeleton key={action} className="skeleton-round" width="23px" height="23px" />
                  ))}
                </div>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
      <div className="table-footer">
        <Skeleton width="98px" />
        <Skeleton width="94px" height="34px" />
      </div>
    </div>
  );
}
