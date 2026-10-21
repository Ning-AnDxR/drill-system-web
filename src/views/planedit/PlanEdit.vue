<template>
  <div class="pt-page" v-if="d">
    <!-- 顶栏 -->
    <div class="pt-card pt-corner acc-cyan top-bar">
      <i class="c1"></i><i class="c2"></i>
      <el-icon style="font-size:18px;color:var(--pt-main)"><EditPen /></el-icon>
      <span class="tb-name">{{ cover.title }}</span>
      <span class="tb-tpl">检修类模板 · 章节化标准格式 V2.1</span>
      <span class="tb-fault" v-if="d.faultIn"><el-icon style="vertical-align:-2px"><Link /></el-icon> 已带入预想故障 {{ d.faultIn }}
        <a class="chg" @click="router.push('/fault-set')">更换故障</a></span>
      <div class="tb-btns">
        <el-button size="small" type="success" @click="preview = true"><el-icon><View /></el-icon>&nbsp;预案预览</el-button>
        <el-button size="small" type="warning" plain @click="selfCheck"><el-icon><DataAnalysis /></el-icon>&nbsp;送仿真自校</el-button>
        <el-button size="small" @click="saveDraft">保存草稿</el-button>
        <el-button size="small" @click="exportWord">导出 Word</el-button>
        <el-button size="small" type="primary" @click="submit"><el-icon><Promotion /></el-icon>&nbsp;提交审批</el-button>
      </div>
    </div>

    <div class="edit-row">
      <!-- 左：章节导航 -->
      <div class="pt-card pt-corner acc-blue pt-fill ch-nav">
        <i class="c1"></i><i class="c2"></i>
        <div class="pt-card-title nav-title">预案章节<em class="nav-sub">（模板固定结构）</em></div>
        <div class="ch-list">
          <div class="ch-item" v-for="(c, i) in chapters" :key="c.k" :class="{ active: cur === c.k }" @click="cur = c.k">
            <span class="ch-idx">{{ (i + 1) < 10 ? '0' + (i + 1) : i + 1 }}</span>
            <span>{{ c.name }}</span>
            <span class="ch-dot" :class="'dot-' + c.state"></span>
          </div>
        </div>
        <div class="ch-foot">
          <div class="legend-line">
            <span><i class="ch-dot dot-auto"></i>自动生成</span>
            <span><i class="ch-dot dot-edit"></i>已编辑</span>
            <span><i class="ch-dot dot-todo"></i>待完善</span>
          </div>
          <el-progress :percentage="donePct" :stroke-width="10" color="#00d4ff" />
        </div>
      </div>

      <!-- 右：章节内容 -->
      <div class="pt-card pt-corner acc-cyan pt-fill ch-panel">
        <i class="c1"></i><i class="c2"></i>

        <template v-if="cur === 'cover'">
          <div class="pt-card-title">封面信息</div>
          <div class="ch-body">
            <div class="doc-box cover-box">
              <div class="cover-t">{{ cover.title }}</div>
              <div class="cover-s">国网定西供电公司电力调度中心 · {{ cover.month }}</div>
            </div>
            <div class="f-row"><span class="fl">预案名称</span><el-input v-model="cover.title" size="small" @input="chapters[0].state = 'edit'" /></div>
            <div class="f-row"><span class="fl">编　制</span><el-input v-model="cover.author" size="small" /></div>
            <div class="f-row"><span class="fl">审　核</span><el-input v-model="cover.auditor" size="small" placeholder="审批通过后填写" /></div>
            <div class="f-row"><span class="fl">批　准</span><el-input v-model="cover.approver" size="small" placeholder="审批通过后填写" /></div>
            <div class="f-row"><span class="fl">编制单位</span><el-input v-model="cover.org" size="small" /></div>
          </div>
        </template>

        <template v-else-if="cur === 'risk'">
          <div class="pt-card-title">风险分析<span class="auto-tag">● 由仿真校核结论自动生成</span>
            <el-button size="small" style="margin-left:12px" @click="rerollRisk"><el-icon><Refresh /></el-icon>&nbsp;重新生成</el-button>
            <el-button size="small" type="warning" plain @click="openReg"><el-icon><Search /></el-icon>&nbsp;对照规程条款</el-button>
          </div>
          <div class="ch-body">
            <div class="doc-box">{{ d.riskText }}</div>
            <div v-if="regQuoted" class="reg-quoted">已引用条款：{{ regQuoted }}</div>
            <div class="risk-chips">
              <div class="rc warn"><el-icon><Warning /></el-icon>事件等级<b>六级电网事件</b><span class="rc-sub">二级重要用户电网侧供电全部中断 · 影响行车</span></div>
              <div class="rc warn">减供负荷<b>48 MW</b><span class="rc-sub">占 6.0%</span></div>
              <div class="rc"><el-icon><CircleCheck /></el-icon>断面潮流越限<b>无</b></div>
              <div class="rc"><el-icon><CircleCheck /></el-icon>设备负载越限<b>无</b></div>
              <div class="rc"><el-icon><CircleCheck /></el-icon>整县全停风险<b>无</b></div>
            </div>
            <div class="risk-note">
              <el-icon style="vertical-align:-2px"><InfoFilled /></el-icon> 生成依据：预想故障 F-2026-0131（1114 漳大牵线故障跳闸）在 #2026-0901 1116 岷大牵线检修方式断面下的 N-1 潮流扫描结论；减供负荷取大草滩牵引变全停失压负荷 48MW（2×31.5MVA · 铁路牵引），占比按定西电网当前用电负荷 800MW 计算；事件等级对照《国家电网有限公司安全事故调查规程》"4.2.6.9 二级重要电力用户电网侧供电全部中断""4.2.6.1 减供负荷 40 兆瓦以上"条款。
            </div>
          </div>
        </template>

        <template v-else-if="cur === 'work'">
          <div class="pt-card-title">二、工作内容及停电范围<span class="auto-tag">● 关联检修计划自动带入</span></div>
          <div class="ch-body">
            <el-table :data="works" size="small" border>
              <el-table-column prop="no" label="序号" width="46" align="center" />
              <el-table-column prop="st" label="变电站(线路)" width="130" />
              <el-table-column label="停电范围" min-width="200">
                <template #default="s"><el-input v-model="s.row.scope" size="small" /></template>
              </el-table-column>
              <el-table-column label="检修、施工项目及内容" min-width="200">
                <template #default="s"><el-input v-model="s.row.item" size="small" /></template>
              </el-table-column>
              <el-table-column label="停电时间" width="150">
                <template #default="s"><el-input v-model="s.row.time" size="small" /></template>
              </el-table-column>
              <el-table-column prop="unit" label="检修单位" width="110" />
            </el-table>
            <div style="margin-top:10px">
              <el-button size="small" plain @click="works.push({ no: works.length + 1, st: '110kV线路', scope: '', item: '', time: '', unit: '输电运检中心' })"><el-icon><Plus /></el-icon>&nbsp;添加检修项</el-button>
            </div>
          </div>
        </template>

        <template v-else-if="cur === 'net'">
          <div class="pt-card-title">一、网架结构示意图<span class="auto-tag">● 由电网拓扑模型自动绘制</span></div>
          <div class="ch-body">
            <div class="doc-box net-box">
              <svg viewBox="0 0 960 300" style="width:100%;max-height:380px">
                <path d="M 205 96 C 380 96 520 130 660 148" fill="none" stroke="#ffd34a" stroke-width="2.4" stroke-dasharray="9 6" />
                <text x="410" y="88" fill="#ffe8a8" font-size="12" text-anchor="middle">1116 岷大牵线（运行 · 9月1-4日停电检修）</text>
                <path d="M 205 210 C 380 210 520 180 660 164" fill="none" stroke="#ff4d5e" stroke-width="2.6" style="filter:drop-shadow(0 0 6px #ff4d5e)" />
                <text x="405" y="236" fill="#ff8ba0" font-size="12" text-anchor="middle">1114 漳大牵线（冷备用 · 检修期间转运行 · 预想故障）</text>
                <circle cx="185" cy="96" r="30" fill="#00d4ff" opacity=".14" /><circle cx="185" cy="96" r="6" fill="#00d4ff" style="filter:drop-shadow(0 0 7px #00d4ff)" />
                <text x="185" y="140" fill="#dcecff" font-size="13" text-anchor="middle" font-weight="bold">岷县变（330kV）</text>
                <circle cx="185" cy="210" r="26" fill="#2f80ff" opacity=".16" /><circle cx="185" cy="210" r="6" fill="#2f80ff" style="filter:drop-shadow(0 0 7px #2f80ff)" />
                <text x="185" y="252" fill="#dcecff" font-size="13" text-anchor="middle" font-weight="bold">漳县变（110kV）</text>
                <rect x="655" y="118" width="130" height="74" rx="8" fill="#a78bfa" opacity=".13" stroke="#a78bfa" stroke-width="1.4" />
                <text x="720" y="150" fill="#e3d9ff" font-size="13.5" text-anchor="middle" font-weight="bold">大草滩牵引变</text>
                <text x="720" y="170" fill="#a78bfa" font-size="10.5" text-anchor="middle">110kV · 2×31.5MVA · 铁路资产</text>
                <text x="720" y="212" fill="#8fa8c9" font-size="10.5" text-anchor="middle">110kV 进线备自投：正常投入 / 检修期间退出</text>
                <path d="M 785 155 L 880 155" stroke="#a78bfa" stroke-width="3" stroke-dasharray="2 5" style="filter:drop-shadow(0 0 5px #a78bfa)" />
                <text x="900" y="159" fill="#a78bfa" font-size="11.5" text-anchor="middle">27.5kV</text>
                <text x="880" y="132" fill="#8fa8c9" font-size="10.5" text-anchor="middle">接触网（铁路）</text>
              </svg>
            </div>
            <div class="net-note">
              <el-icon style="vertical-align:-2px"><InfoFilled /></el-icon> 示意图随电网模型与检修方式动态刷新；可在
              <a class="chg" @click="router.push('/topology')">全网拓扑</a> / <a class="chg" @click="router.push('/station')">厂站接线图</a> 中查看详细模型。
            </div>
          </div>
        </template>

        <template v-else-if="cur === 'normal'">
          <div class="pt-card-title">三、系统正常运行方式<span class="auto-tag">● 取自方式快照 · 自动填充</span></div>
          <div class="ch-body">
            <el-input type="textarea" :rows="6" v-model="normalText" />
            <div class="sub-note">数据来源：当前基准断面（2026-08-28 08:45）· 大草滩牵引变供电片区运行方式。</div>
          </div>
        </template>

        <template v-else-if="cur === 'load'">
          <div class="pt-card-title">四、近期负荷情况<span class="auto-tag">● 取自状态估计断面</span></div>
          <div class="ch-body">
            <el-input type="textarea" :rows="4" v-model="loadText" />
            <div class="kv-form">
              <div class="f-row"><span class="fl">大草滩牵引变</span><b>48 MW（2×31.5MVA · 昼夜波动 30~52MW）</b></div>
              <div class="f-row"><span class="fl">1116 岷大牵线</span><b>48 MW · 负载率 41%</b></div>
              <div class="f-row"><span class="fl">1114 漳大牵线</span><b>冷备用（0 MW）</b></div>
            </div>
          </div>
        </template>

        <template v-else-if="cur === 'adj'">
          <div class="pt-card-title">五、检修期间运行方式调整<span class="auto-tag">● 由方式单自动生成</span></div>
          <div class="ch-body">
            <el-input type="textarea" :rows="7" v-model="adjText" />
          </div>
        </template>

        <template v-else-if="cur === 'danger'">
          <div class="pt-card-title">六、危险点预控<span class="auto-tag">● 按部门自规则库生成</span></div>
          <div class="ch-body">
            <div v-for="(dv, i) in dangers" :key="i" class="step-item danger-item">
              <span class="step-role">{{ dv.dept }}</span>
              <el-input type="textarea" :rows="2" v-model="dv.text" class="step-txt" />
              <el-button size="small" type="danger" plain circle @click="dangers.splice(i, 1)"><el-icon><Delete /></el-icon></el-button>
            </div>
            <el-button size="small" plain style="margin-top:8px" @click="dangers.push({ dept: '新部门', text: '' })"><el-icon><Plus /></el-icon>&nbsp;添加部门措施</el-button>
          </div>
        </template>

        <template v-else-if="cur === 'steps'">
          <div class="pt-card-title">七、事故预案<span class="auto-tag">● 规则引擎推理草稿 · 步骤化编辑</span></div>
          <div class="ch-body">
            <div class="scn-title">（一）1116 岷大牵线检修期间，1114 漳大牵线故障跳闸处置步骤</div>
            <div class="step-list">
              <div v-for="(s, i) in steps" :key="i" class="step-item" :class="{ branch: s.br }">
                <span class="step-no">{{ s.no }}</span>
                <span v-if="s.br" class="br-badge">分支</span>
                <span class="step-role">{{ s.role }}</span>
                <el-input v-model="s.text" size="small" class="step-txt" />
                <el-button size="small" type="danger" plain circle @click="steps.splice(i, 1)"><el-icon><Delete /></el-icon></el-button>
              </div>
            </div>
            <div style="margin:6px 0 2px">
              <el-button size="small" plain @click="steps.push({ no: steps.length + 1 + '.', role: '地调', text: '（新步骤）' })"><el-icon><Plus /></el-icon>&nbsp;添加步骤</el-button>
              <el-button size="small" plain @click="steps.push({ no: steps.length + 1 + '.', role: '地调', text: '若××成功：', br: true })"><el-icon><Operation /></el-icon>&nbsp;添加分支</el-button>
            </div>
            <div class="sub-note">
              <el-icon style="vertical-align:-2px"><InfoFilled /></el-icon> 步骤格式："编号 + 角色（地调/监控班/运维班/运检中心/兰铁电调等铁路方）+ 动作对象"；分支步骤将进入演练推演页作为快照分叉点。
            </div>
          </div>
        </template>

        <template v-else-if="cur === 'transfer'">
          <div class="pt-card-title">八、配网转供方案<span class="auto-tag">● 转供路径搜索自动生成</span></div>
          <div class="ch-body">
            <el-table :data="transfers" size="small" border>
              <el-table-column prop="no" label="序号" width="46" align="center" />
              <el-table-column label="失压线路 / 片区" min-width="180">
                <template #default="s"><el-input v-model="s.row.from" size="small" /></template>
              </el-table-column>
              <el-table-column label="转供电源" min-width="150">
                <template #default="s"><el-input v-model="s.row.to" size="small" /></template>
              </el-table-column>
              <el-table-column label="操作明细（倒闸操作）" min-width="290">
                <template #default="s"><el-input v-model="s.row.ops" size="small" /></template>
              </el-table-column>
            </el-table>
            <div class="sub-note">
              <el-icon style="vertical-align:-2px"><InfoFilled /></el-icon> 转供路径由 35kV 配网模型拓扑搜索生成，操作明细含分段开关编号，与厂站接线图 / 全网拓扑联动校验。
            </div>
          </div>
        </template>

        <!-- 底部状态条 -->
        <div class="act-bar">
          草稿 V1.0 · 最近保存 2026-08-27 14:30 · 修订留痕 6 条
          <span class="act-right">共 {{ chapters.length }} 章节 · 自动生成 {{ autoCnt }} 章 · 编制完成度 {{ donePct }}%</span>
        </div>
      </div>
    </div>

    <!-- 对照《安全事故调查规程》条款 -->
    <el-dialog v-model="regDlg" width="720px" top="6vh" title="对照《国家电网有限公司安全事故调查规程》— 电网事件分级条款">
      <div class="reg-head">
        <el-input v-model="regKw" size="small" placeholder="搜索条款号 / 类别 / 内容（如：减供负荷、4.2.6）" style="width:320px" clearable @input="loadRegs" />
        <span class="reg-tip">勾选条款后点"插入所选条款"，将替换风险分析段中的引用句</span>
      </div>
      <div class="reg-list pt-scroll">
        <template v-for="g in regGroups" :key="g.name">
          <div class="reg-group">{{ g.name }}（{{ g.items.length }} 条）</div>
          <el-checkbox-group v-model="regChecked">
            <div v-for="c in g.items" :key="c.clause" class="reg-item">
              <el-checkbox :label="c.clause">
                <b class="reg-no">{{ c.clause }}</b>
                <span v-if="c.category" class="reg-cat">{{ c.category }}</span>
              </el-checkbox>
              <div class="reg-content">{{ c.content }}</div>
            </div>
          </el-checkbox-group>
        </template>
        <div v-if="!regGroups.length" class="reg-empty">未匹配到条款</div>
      </div>
      <template #footer>
        <el-button size="small" @click="regDlg = false">取 消</el-button>
        <el-button size="small" type="primary" :disabled="!regChecked.length" @click="insertRegs">插入所选条款（{{ regChecked.length }}）</el-button>
      </template>
    </el-dialog>

    <!-- 预案预览（Word 文档版式） -->
    <div class="pv-mask" v-if="preview">
      <div class="pv-top">
        <el-icon style="font-size:18px;color:#7dffc4"><Document /></el-icon>
        <span class="pv-t">预案预览</span>
        <span class="pv-sub">与"导出 Word"同版式 · 内容随编制实时更新</span>
        <el-button size="small" style="margin-left:auto" @click="preview = false">关闭预览</el-button>
      </div>
      <div class="pv-scroll">
        <div class="pv-paper cover">
          <div class="pv-org">国网定西供电公司电力调度中心</div>
          <div class="pv-redline"></div>
          <div class="pv-doc-title">{{ cover.title }}</div>
          <div class="pv-doc-sub">（事故预案）</div>
          <div class="pv-cover-mid">
            <div class="pv-cover-row"><span class="k">批准</span><span class="v">{{ cover.approver || '　' }}</span></div>
            <div class="pv-cover-row"><span class="k">审核</span><span class="v">{{ cover.auditor || '　' }}</span></div>
            <div class="pv-cover-row"><span class="k">编制</span><span class="v">{{ cover.author }}</span></div>
            <div class="pv-cover-row"><span class="k">编制单位</span><span class="v">{{ cover.org }}</span></div>
          </div>
          <div class="pv-cover-foot">{{ cover.month }}</div>
        </div>

        <div class="pv-paper">
          <p class="pv-p">{{ d.riskText }}</p>
          <div class="pv-h">一、网架结构示意图</div>
          <div class="pv-net">
            <svg viewBox="0 0 960 300" style="width:100%;max-height:340px">
              <path d="M 205 96 C 380 96 520 130 660 148" fill="none" stroke="#d4a017" stroke-width="2.2" stroke-dasharray="9 6" />
              <text x="410" y="88" fill="#8a6d1a" font-size="12" text-anchor="middle" font-family="SimSun">1116 岷大牵线（运行 · 9月1-4日停电检修）</text>
              <path d="M 205 210 C 380 210 520 180 660 164" fill="none" stroke="#c00000" stroke-width="2.4" />
              <text x="405" y="236" fill="#c00000" font-size="12" text-anchor="middle" font-family="SimSun">1114 漳大牵线（冷备用 · 检修期间转运行 · 预想故障）</text>
              <circle cx="185" cy="96" r="28" fill="#1f4e79" opacity=".12" /><circle cx="185" cy="96" r="5.5" fill="#1f4e79" />
              <text x="185" y="138" fill="#111" font-size="13" text-anchor="middle" font-weight="bold" font-family="SimHei">岷县变（330kV）</text>
              <circle cx="185" cy="210" r="25" fill="#1f4e79" opacity=".14" /><circle cx="185" cy="210" r="5.5" fill="#1f4e79" />
              <text x="185" y="250" fill="#111" font-size="13" text-anchor="middle" font-weight="bold" font-family="SimHei">漳县变（110kV）</text>
              <rect x="655" y="118" width="130" height="74" rx="6" fill="none" stroke="#1f4e79" stroke-width="1.3" />
              <text x="720" y="150" fill="#111" font-size="13.5" text-anchor="middle" font-weight="bold" font-family="SimHei">大草滩牵引变</text>
              <text x="720" y="170" fill="#555" font-size="10.5" text-anchor="middle" font-family="SimSun">110kV · 2×31.5MVA · 铁路资产</text>
              <text x="720" y="212" fill="#666" font-size="10.5" text-anchor="middle" font-family="SimSun">110kV 进线备自投：正常投入 / 检修期间退出</text>
              <path d="M 785 155 L 880 155" stroke="#1f4e79" stroke-width="2.6" stroke-dasharray="2 5" />
              <text x="900" y="159" fill="#1f4e79" font-size="11" text-anchor="middle" font-family="SimSun">27.5kV</text>
              <text x="878" y="132" fill="#666" font-size="10.5" text-anchor="middle" font-family="SimSun">接触网（铁路）</text>
            </svg>
          </div>
          <div class="pv-h">二、工作内容及停电范围</div>
          <table class="pv-tbl">
            <tr><th style="width:36px">序号</th><th style="width:100px">变电站(线路)</th><th>停电范围</th><th>检修、施工项目及内容</th><th style="width:120px">停电时间</th><th style="width:86px">检修单位</th></tr>
            <tr v-for="w in works" :key="w.no">
              <td class="c">{{ w.no }}</td><td>{{ w.st }}</td><td>{{ w.scope }}</td><td>{{ w.item }}</td><td>{{ w.time }}</td><td>{{ w.unit }}</td>
            </tr>
          </table>
          <div class="pv-h">三、系统正常运行方式</div>
          <p class="pv-p" v-for="(ln, i) in normalText.split('\n')" :key="'n' + i">{{ ln }}</p>
          <div class="pv-h">四、近期负荷情况</div>
          <p class="pv-p">{{ loadText }}</p>
          <div class="pv-h">五、检修期间运行方式调整</div>
          <p class="pv-p" v-for="(ln, i) in adjText.split('\n')" :key="'a' + i">{{ ln }}</p>
          <div class="pv-h">六、危险点预控</div>
          <p class="pv-p" v-for="(dv, i) in dangers" :key="'d' + i">{{ dv.dept }}{{ dv.text }}</p>
          <div class="pv-h">七、事故预案</div>
          <div class="pv-scen">（一）1116 岷大牵线检修期间，1114 漳大牵线故障跳闸处置步骤</div>
          <p class="pv-p noind" v-for="(s, i) in steps" :key="'s' + i">{{ s.no }}{{ s.br ? '' : s.role }}{{ s.text }}</p>
          <div class="pv-h">八、配网转供方案</div>
          <p class="pv-p noind" v-for="t in transfers" :key="t.no">{{ t.no }}.{{ t.from }}负荷转移至{{ t.to }}供电（{{ t.ops }}）。</p>
        </div>
      </div>
    </div>
  </div>

  <div v-else class="pt-page"><div class="pt-card pt-fill load-fill"><span class="load-txt">{{ failed ? '数据加载失败' : '数据加载中…' }}</span></div></div>
</template>

<!-- P8 预案编制（原型 plan-edit.html 移植；9-04 决议：强送失败分支一句转供、一次审批） -->
<script setup>
import { CircleCheck, DataAnalysis, Delete, Document, EditPen, InfoFilled, Link, Operation, Plus, Promotion, Refresh, Search, View, Warning } from '@element-plus/icons-vue'
import { ElMessage, ElMessageBox } from 'element-plus'
import { computed, onMounted, reactive, ref } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { downloadBlob, exportPlanWord, listRegulations, planEditDraft, savePlanDraft } from '../../api/plan'

const route = useRoute()
const router = useRouter()

const d = ref(null)
const failed = ref(false)
const cur = ref('risk')
const preview = ref(false)
const chapters = reactive([
  { k: 'cover', name: '封面信息', state: 'auto' },
  { k: 'risk', name: '风险分析', state: 'auto' },
  { k: 'net', name: '一、网架结构示意图', state: 'auto' },
  { k: 'work', name: '二、工作内容及停电范围', state: 'auto' },
  { k: 'normal', name: '三、系统正常运行方式', state: 'auto' },
  { k: 'load', name: '四、近期负荷情况', state: 'auto' },
  { k: 'adj', name: '五、检修期间运行方式调整', state: 'auto' },
  { k: 'danger', name: '六、危险点预控', state: 'auto' },
  { k: 'steps', name: '七、事故预案', state: 'auto' },
  { k: 'transfer', name: '八、配网转供方案', state: 'auto' }
])
const cover = ref({})
const works = ref([])
const dangers = ref([])
const steps = ref([])
const transfers = ref([])
const normalText = ref('')
const loadText = ref('')
const adjText = ref('')

const autoCnt = computed(() => chapters.filter(c => c.state === 'auto').length)
const donePct = computed(() => Math.round(chapters.filter(c => c.state !== 'todo').length / chapters.length * 100))

onMounted(async () => {
  try {
    d.value = await planEditDraft(route.query.fault || '')
    cover.value = d.value.cover
    works.value = d.value.works
    dangers.value = d.value.dangers
    steps.value = d.value.steps
    transfers.value = d.value.transfers
    normalText.value = d.value.normalText
    loadText.value = d.value.loadText
    adjText.value = d.value.adjText
  } catch (e) {
    failed.value = true
  }
})

function rerollRisk() {
  ElMessage.success('已按最新断面重新生成风险分析段（2026-08-28 08:45 断面 · #2026-0901 检修方式 N-1 扫描）')
}

/* ---- 对照规程条款（REGULATION_CLAUSE，用户整理版导入） ---- */
const regDlg = ref(false)
const regKw = ref('')
const regulations = ref([])
const regChecked = ref([])
const regQuoted = ref('')

const regGroups = computed(() => {
  const by = {}
  regulations.value.forEach(c => {
    ;(by[c.levelName || '其他'] = by[c.levelName || '其他'] || []).push(c)
  })
  return Object.keys(by).map(name => ({ name, items: by[name] }))
})

function openReg() {
  regDlg.value = true
  if (!regulations.value.length) loadRegs()
}

function loadRegs() {
  listRegulations(regKw.value.trim()).then(list => {
    regulations.value = list
  }).catch(() => {})
}

function insertRegs() {
  const sel = regulations.value.filter(c => regChecked.value.includes(c.clause))
  if (!sel.length) return
  const quote = '参照《国家电网有限公司安全事故调查规程》' +
    sel.map(s => '"' + s.clause + (s.category ? ' ' + s.category : '') + '"').join('') + '条款'
  const re = /参照《国家电网有限公司安全事故调查规程》[^；]*条款/
  if (re.test(d.value.riskText)) {
    d.value.riskText = d.value.riskText.replace(re, quote)
  } else {
    d.value.riskText = d.value.riskText.replace(/([；。])?$/, m => (m || '；') + quote + '，') + '存在相应等级电网事件风险'
  }
  regQuoted.value = sel.map(s => s.clause).join('、')
  chapters[1].state = 'edit'
  regDlg.value = false
  ElMessage.success('已插入 ' + sel.length + ' 条规程条款引用（保存草稿后落库）')
}

function saveDraft() {
  const content = {
    cover: cover.value, riskText: d.value.riskText, works: works.value,
    normalText: normalText.value, loadText: loadText.value, adjText: adjText.value,
    dangers: dangers.value, steps: steps.value, transfers: transfers.value,
    faultIn: d.value.faultIn
  }
  savePlanDraft('YJ-2026-0131', content).then(r => {
    ElMessage.success('草稿已保存（' + r.ver + ' · ' + r.savedTime + '，落库）')
  }).catch(() => {})
}

function exportWord() {
  exportPlanWord('YJ-2026-0131').then(resp => {
    downloadBlob(resp, (cover.value.title || '事故预案').replaceAll(/[\\/:*?"<>|]/g, '') + '.docx')
    ElMessage.success('已按现行模板格式导出 Word')
  }).catch(() => {})
}

function selfCheck() {
  ElMessage.info('正在携带当前草稿进入仿真校核（强送电双分支推演）…')
  setTimeout(() => {
    router.push({ path: '/plan-verify', query: { plan: 'YJ-2026-0131', autorun: '1' } })
  }, 700)
}

function submit() {
  ElMessageBox.confirm(
    '预案编制完成度 ' + donePct.value + '%。提交时系统将自动完成仿真自校（未通过不可送审，退回修订），通过后进入审批流程（方式专责互审，编制人≠审批人），确认提交？',
    '提交审批（送审即自校）',
    { confirmButtonText: '自动自校并送审', cancelButtonText: '继续编辑', type: 'info' }
  ).then(() => {
    ElMessage.success('仿真自校有条件通过（RPT-2026-089）· 已提交审批 · YJ-2026-0131 V1.0（演示）')
    setTimeout(() => router.push('/plan-manage'), 900)
  }).catch(() => {})
}
</script>

<style scoped>
.top-bar { flex: 0 0 56px; display: flex; align-items: center; gap: 12px; padding: 0 16px; }
.tb-name { font-size: 15px; font-weight: bold; color: #eaf6ff; letter-spacing: 1px; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; max-width: 440px; }
.tb-tpl { font-size: 10.5px; padding: 2px 8px; border-radius: 3px; background: rgba(0, 212, 255, .12); border: 1px solid rgba(0, 212, 255, .4); color: #7fe0ff; letter-spacing: 1px; white-space: nowrap; }
.tb-fault { font-size: 11.5px; color: #ffe8a8; white-space: nowrap; }
.chg { color: var(--pt-main); margin-left: 6px; border-bottom: 1px dashed rgba(0, 212, 255, .5); cursor: pointer; }
.tb-btns { margin-left: auto; display: flex; gap: 8px; flex: none; }
.edit-row { flex: 1 1 0; min-height: 0; display: grid; grid-template-columns: 280px 1fr; gap: 12px; }

.ch-nav { display: flex; flex-direction: column; min-height: 0; }
.nav-title { margin: 12px 12px 4px; }
.nav-sub { font-size: 10.5px; color: var(--pt-text2); font-weight: normal; margin-left: 6px; font-style: normal; }
.ch-list { flex: 1 1 0; overflow-y: auto; padding: 6px 8px; }
.ch-item { display: flex; align-items: center; gap: 8px; padding: 10px 10px; border-radius: 4px; cursor: pointer; font-size: 12.5px; color: var(--pt-text2); border: 1px solid transparent; transition: all .2s; margin-bottom: 3px; }
.ch-item:hover { color: #dcecff; background: rgba(0, 212, 255, .06); }
.ch-item.active { color: #7fe0ff; background: rgba(0, 212, 255, .12); border-color: rgba(0, 212, 255, .4); box-shadow: inset 2px 0 0 var(--pt-main), 0 0 12px rgba(0, 212, 255, .15); }
.ch-idx { font-family: Consolas; font-size: 11px; color: var(--pt-text2); flex: 0 0 20px; }
.ch-item.active .ch-idx { color: var(--pt-main); }
.ch-dot { margin-left: auto; width: 7px; height: 7px; border-radius: 50%; flex: 0 0 7px; display: inline-block; }
.dot-auto { background: #00ff9d; box-shadow: 0 0 7px #00ff9d; }
.dot-edit { background: #ffd34a; box-shadow: 0 0 7px #ffd34a; }
.dot-todo { background: rgba(143, 168, 201, .4); }
.ch-foot { flex: 0 0 auto; padding: 10px 14px; border-top: 1px solid rgba(0, 212, 255, .15); }
.legend-line { display: flex; gap: 12px; font-size: 10.5px; color: var(--pt-text2); margin-bottom: 8px; align-items: center; }
.legend-line span { display: flex; align-items: center; }
.legend-line .ch-dot { margin: 0 4px 0 0; }

.ch-panel { display: flex; flex-direction: column; min-height: 0; }
.ch-body { flex: 1 1 0; overflow-y: auto; padding-right: 4px; }
.auto-tag { font-size: 10.5px; padding: 1px 8px; border-radius: 3px; background: rgba(0, 255, 157, .1); color: #7dffc4; border: 1px solid rgba(0, 255, 157, .4); margin-left: 10px; font-weight: normal; }
.doc-box { background: rgba(4, 11, 30, .5); border: 1px solid rgba(0, 212, 255, .2); border-radius: 6px; padding: 16px 20px; font-size: 13px; line-height: 2.05; color: #dcecff; text-align: justify; }
.cover-box { text-align: center; margin-bottom: 14px; }
.cover-t { font-size: 19px; font-weight: bold; color: #eaf6ff; letter-spacing: 2px; line-height: 1.8; }
.cover-s { font-size: 12px; color: var(--pt-text2); margin-top: 6px; }
.risk-chips { display: flex; gap: 10px; flex-wrap: wrap; margin-top: 12px; }
.rc { display: flex; align-items: center; gap: 6px; font-size: 11.5px; padding: 5px 12px; border-radius: 4px; background: rgba(9, 22, 48, .7); border: 1px solid rgba(0, 255, 157, .3); color: #dcecff; }
.rc b { color: #7dffc4; font-family: Consolas; }
.rc-sub { color: var(--pt-text2); }
.rc.warn { border-color: rgba(255, 77, 94, .4); }
.rc.warn b { color: #ff8ba0; }
.risk-note { font-size: 11px; color: var(--pt-text2); margin-top: 12px; line-height: 1.8; }
.reg-quoted { font-size: 11.5px; color: #7dffc4; margin-top: 8px; }
.reg-head { display: flex; align-items: center; gap: 12px; margin-bottom: 10px; }
.reg-tip { font-size: 11.5px; color: var(--pt-text2); }
.reg-list { max-height: 56vh; overflow-y: auto; border: 1px solid rgba(0, 212, 255, .2); border-radius: 4px; padding: 8px 12px; background: rgba(6, 16, 38, .4); }
.reg-group { font-size: 12px; color: #7fe0ff; letter-spacing: 1px; margin: 8px 0 4px; border-bottom: 1px dashed rgba(0, 212, 255, .2); padding-bottom: 3px; }
.reg-item { padding: 4px 0 6px; border-bottom: 1px dashed rgba(0, 212, 255, .08); }
.reg-no { font-family: Consolas, monospace; color: #9fecff; margin-right: 8px; }
.reg-cat { font-size: 11.5px; color: var(--pt-text); }
.reg-content { font-size: 11px; color: var(--pt-text2); line-height: 1.7; margin: 2px 0 0 24px; }
.reg-empty { color: var(--pt-text2); text-align: center; padding: 24px 0; font-size: 12px; }
.net-box { text-align: center; padding: 8px; }
.net-note { font-size: 11px; color: var(--pt-text2); margin-top: 10px; }
.sub-note { font-size: 11px; color: var(--pt-text2); margin-top: 8px; }
.f-row { display: grid; grid-template-columns: 110px 1fr; gap: 10px; margin-bottom: 12px; font-size: 12.5px; align-items: center; }
.fl { color: var(--pt-text2); text-align: right; }
.kv-form b { color: #eaf6ff; font-weight: normal; font-family: Consolas, monospace; }
.step-list { margin-top: 6px; }

.step-item { display: flex; align-items: flex-start; gap: 8px; padding: 6px 8px; border-radius: 4px; margin-bottom: 4px; border: 1px solid rgba(0, 212, 255, .12); background: rgba(0, 212, 255, .03); transition: all .2s; }
.step-item:hover { border-color: rgba(0, 212, 255, .4); }
.step-no { font-family: Consolas; color: var(--pt-main); flex: 0 0 26px; font-size: 12.5px; padding-top: 5px; }
.step-role { font-size: 10.5px; padding: 1px 8px; border-radius: 3px; flex: 0 0 auto; margin-top: 3px; white-space: nowrap; background: rgba(0, 212, 255, .13); border: 1px solid rgba(0, 212, 255, .4); color: #7fe0ff; }
.step-txt { flex: 1; }
.step-item.branch { margin-left: 36px; border-color: rgba(255, 211, 74, .35); background: rgba(255, 211, 74, .04); }
.step-item.branch .step-role { background: rgba(255, 211, 74, .12); border-color: rgba(255, 211, 74, .4); color: #ffe8a8; }
.br-badge { font-size: 10px; color: #ffe8a8; border: 1px dashed rgba(255, 211, 74, .5); border-radius: 3px; padding: 1px 6px; margin-top: 3px; white-space: nowrap; }
.danger-item { align-items: flex-start; }
.scn-title { font-size: 13.5px; font-weight: bold; color: #eaf6ff; margin: 14px 0 8px; letter-spacing: 1px; }
.scn-title::before { content: ""; display: inline-block; width: 4px; height: 12px; background: var(--pt-main); margin-right: 8px; box-shadow: 0 0 8px var(--pt-main); }
.act-bar { flex: 0 0 50px; display: flex; align-items: center; gap: 12px; padding: 0 16px; font-size: 12px; color: var(--pt-text2); }
.act-right { margin-left: auto; }

.pv-mask { position: fixed; inset: 0; z-index: 1200; background: rgba(2, 8, 20, .82); backdrop-filter: blur(4px); display: flex; flex-direction: column; align-items: center; }
.pv-top { flex: 0 0 52px; width: 100%; display: flex; align-items: center; gap: 14px; padding: 0 22px; box-sizing: border-box; }
.pv-t { font-size: 14px; font-weight: bold; color: #eaf6ff; letter-spacing: 2px; }
.pv-sub { font-size: 11.5px; color: var(--pt-text2); }
.pv-scroll { flex: 1 1 0; min-height: 0; overflow-y: auto; padding: 10px 0 40px; width: 100%; }
.pv-paper { width: 820px; max-width: 94vw; margin: 0 auto 26px; background: #fff; color: #191919; box-shadow: 0 12px 46px rgba(0, 0, 0, .55); padding: 88px 96px; box-sizing: border-box; font-family: "FangSong", "仿宋", "FangSong_GB2312", "STFangsong", serif; }
.pv-paper.cover { min-height: 1020px; display: flex; flex-direction: column; }
.pv-org { text-align: center; font-size: 14px; letter-spacing: 3px; font-family: "SimSun", "宋体", serif; color: #333; }
.pv-redline { border-bottom: 2px solid #a00; width: 120px; margin: 10px auto 0; }
.pv-doc-title { font-family: "SimHei", "黑体", "Microsoft YaHei", sans-serif; font-size: 24px; font-weight: bold; text-align: center; line-height: 1.7; color: #000; margin: 26px 0 6px; }
.pv-doc-sub { font-size: 15px; text-align: center; letter-spacing: 2px; margin-bottom: 34px; font-family: "SimSun", "宋体", serif; }
.pv-cover-mid { flex: 1; display: flex; flex-direction: column; justify-content: center; gap: 26px; padding: 0 60px; }
.pv-cover-row { display: flex; align-items: flex-end; font-size: 16px; font-family: "KaiTi", "楷体", "SimSun", serif; }
.pv-cover-row .k { letter-spacing: 2em; flex: 0 0 auto; }
.pv-cover-row .v { flex: 1; border-bottom: 1px solid #333; text-align: center; padding: 0 10px 3px; font-family: "KaiTi", "楷体", serif; }
.pv-cover-foot { text-align: center; font-size: 15px; font-family: "SimSun", "宋体", serif; letter-spacing: 1px; color: #333; }
.pv-h { font-family: "SimHei", "黑体", "Microsoft YaHei", sans-serif; font-size: 16.5px; font-weight: bold; margin: 26px 0 12px; color: #000; }
.pv-p { font-size: 15px; line-height: 2.05; text-indent: 2em; margin: 0 0 4px; text-align: justify; }
.pv-p.noind { text-indent: 0; }
.pv-tbl { width: 100%; border-collapse: collapse; margin: 8px 0 14px; font-size: 13.5px; font-family: "SimSun", "宋体", serif; }
.pv-tbl th, .pv-tbl td { border: 1px solid #444; padding: 6px 8px; line-height: 1.7; vertical-align: top; text-align: left; }
.pv-tbl th { background: #f2f2f2; font-weight: bold; text-align: center; font-family: "SimHei", "黑体", sans-serif; }
.pv-tbl td.c { text-align: center; }
.pv-net { text-align: center; margin: 6px 0 12px; }
.pv-scen { font-family: "SimHei", "黑体", sans-serif; font-weight: bold; font-size: 15px; margin: 16px 0 8px; }
.load-fill { align-items: center; justify-content: center; }
.load-txt { color: var(--pt-text2); letter-spacing: 2px; }
</style>
